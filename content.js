/**
 * LinkFlow content script — text expansion engine.
 * Runs in every frame. No network requests; reads from in-memory cache only.
 */

// ─── State ────────────────────────────────────────────────────────────────────

/** @type {Record<string, string>} */
let shortcuts = {};
let enabled = true;

/** @type {{ el: HTMLElement, originalValue: string, originalCursor: number, timestamp: number } | null} */
let lastExpansion = null;

/** The last input/textarea/contenteditable that had focus before a palette open. */
let lastFocusedInput = null;

/** Active command palette overlay element. */
let paletteOverlay = null;

/** True while replaceInInput is dispatching synthetic events — prevents re-entry in the input listener. */
let isReplacing = false;

// ─── Cache Initialisation ─────────────────────────────────────────────────────

chrome.storage.local.get(['linkflow_shortcuts', 'linkflow_enabled'], (result) => {
  shortcuts = result.linkflow_shortcuts || {};
  enabled = result.linkflow_enabled !== false;
});

chrome.storage.onChanged.addListener((changes) => {
  if (changes.linkflow_shortcuts) shortcuts = changes.linkflow_shortcuts.newValue || {};
  if (changes.linkflow_enabled) enabled = changes.linkflow_enabled.newValue !== false;
});

// ─── Trigger Detection ────────────────────────────────────────────────────────

/** Matches //+word at end of string (with trailing space). */
const TRIGGER_RE = /\/\/\+(\w+)[ ]$/;
const TRIGGER_RE_ENTER = /\/\/\+(\w+)$/;
/** Matches //+ followed by zero or more word chars at end — used for live preview. */
const PARTIAL_TRIGGER_RE = /\/\/\+(\w*)$/;

/**
 * Attempt expansion on the given element when a completion key is pressed.
 * @param {HTMLInputElement|HTMLTextAreaElement} el
 * @param {boolean} isEnter
 */
function tryExpandInput(el, isEnter) {
  if (!enabled) return false;
  if (el.type === 'password') return false;

  const cursor = el.selectionStart ?? el.value.length;
  const textBeforeCursor = el.value.slice(0, cursor);
  const re = isEnter ? TRIGGER_RE_ENTER : TRIGGER_RE;
  const match = textBeforeCursor.match(re);
  if (!match) return false;

  const keyword = match[1];
  const expansion = shortcuts[keyword];
  if (expansion === undefined) return false;

  replaceInInput(el, keyword, expansion, isEnter);
  return true;
}

/**
 * Attempt expansion on a contenteditable element.
 * @param {HTMLElement} el
 * @param {boolean} isEnter
 */
function tryExpandContentEditable(el, isEnter) {
  if (!enabled) return false;

  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return false;

  const range = sel.getRangeAt(0);
  const node = range.startContainer;
  if (node.nodeType !== Node.TEXT_NODE) return false;

  const textBeforeCursor = node.textContent.slice(0, range.startOffset);
  const re = isEnter ? TRIGGER_RE_ENTER : TRIGGER_RE;
  const match = textBeforeCursor.match(re);
  if (!match) return false;

  const keyword = match[1];
  const expansion = shortcuts[keyword];
  if (expansion === undefined) return false;

  const triggerWithPrefix = '//+' + keyword + (isEnter ? '' : ' ');
  replaceInContentEditable(el, expansion, triggerWithPrefix, range, node);
  return true;
}

// ─── Replacement Functions ────────────────────────────────────────────────────

/**
 * Replace trigger with expansion in an input or textarea.
 * Dispatches synthetic events so React/Vue/Angular register the change.
 * @param {HTMLInputElement|HTMLTextAreaElement} el
 * @param {string} keyword
 * @param {string} expansion
 * @param {boolean} isEnter
 */
function replaceInInput(el, keyword, expansion, isEnter) {
  const cursor = el.selectionStart ?? el.value.length;
  const before = el.value.slice(0, cursor);
  const after = el.value.slice(cursor);
  const triggerWithPrefix = '//+' + keyword + (isEnter ? '' : ' ');
  const newBefore = before.slice(0, before.length - triggerWithPrefix.length) + expansion;

  // Save undo state before modifying
  lastExpansion = { el, originalValue: el.value, originalCursor: cursor, timestamp: Date.now() };

  el.value = newBefore + after;
  const newCursor = newBefore.length;
  el.setSelectionRange(newCursor, newCursor);

  isReplacing = true;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  isReplacing = false;

  showTooltip(el);
}

/**
 * Replace trigger with expansion in a contenteditable element using Range/Selection APIs.
 * @param {HTMLElement} el
 * @param {string} expansion
 * @param {string} triggerWithPrefix
 * @param {Range} range
 * @param {Text} textNode
 */
function replaceInContentEditable(el, expansion, triggerWithPrefix, range, textNode) {
  const offset = range.startOffset;
  const deleteStart = offset - triggerWithPrefix.length;

  // Save undo state
  lastExpansion = {
    el,
    originalValue: el.innerHTML,
    originalCursor: offset,
    timestamp: Date.now(),
    isContentEditable: true,
  };

  // Delete the trigger text
  textNode.textContent =
    textNode.textContent.slice(0, deleteStart) +
    textNode.textContent.slice(offset);

  // Insert expansion as a text node
  const expansionNode = document.createTextNode(expansion);
  const insertRange = document.createRange();
  insertRange.setStart(textNode, deleteStart);
  insertRange.collapse(true);
  insertRange.insertNode(expansionNode);

  // Move cursor to end of inserted expansion
  const sel = window.getSelection();
  const newRange = document.createRange();
  newRange.setStartAfter(expansionNode);
  newRange.collapse(true);
  sel.removeAllRanges();
  sel.addRange(newRange);

  el.dispatchEvent(new Event('input', { bubbles: true }));

  showTooltip(el);
}

// ─── Tooltip ──────────────────────────────────────────────────────────────────

/** Show a "✓ Expanded!" tooltip above the given element. */
function showTooltip(el) {
  const existing = document.getElementById('lf-tooltip');
  if (existing) existing.remove();

  const rect = el.getBoundingClientRect();
  const tip = document.createElement('div');
  tip.id = 'lf-tooltip';
  tip.textContent = '✓ Expanded!';
  Object.assign(tip.style, {
    position: 'fixed',
    left: rect.left + rect.width / 2 + 'px',
    top: rect.top - 36 + 'px',
    transform: 'translateX(-50%)',
    background: '#1a1a2e',
    color: '#fff',
    fontSize: '12px',
    fontFamily: 'system-ui, sans-serif',
    padding: '5px 10px',
    borderRadius: '6px',
    boxShadow: '0 2px 8px rgba(0,0,0,0.35)',
    zIndex: '2147483647',
    pointerEvents: 'none',
    opacity: '0',
    transition: 'opacity 0.15s ease',
    whiteSpace: 'nowrap',
  });

  document.documentElement.appendChild(tip);
  // Trigger fade-in
  requestAnimationFrame(() => {
    tip.style.opacity = '1';
    setTimeout(() => {
      tip.style.opacity = '0';
      setTimeout(() => tip.remove(), 200);
    }, 1200);
  });
}

// ─── Inline Preview Dropdown ─────────────────────────────────────────────────

/** @type {HTMLElement|null} */
let previewDropdown = null;
/** @type {Array<{el: HTMLElement, keyword: string, expansion: string}>} */
let previewItems = [];
let previewIndex = 0;
/** @type {HTMLElement|null} The input the preview is anchored to. */
let previewTarget = null;

function closePreview() {
  if (previewDropdown) {
    previewDropdown.remove();
    previewDropdown = null;
    previewItems = [];
    previewIndex = 0;
    previewTarget = null;
  }
}

/**
 * Create or update the preview dropdown below `el` with `matches`.
 * @param {HTMLInputElement|HTMLTextAreaElement} el
 * @param {string} partial - characters typed after //+
 * @param {Array<[string, string]>} matches - [keyword, expansion] pairs
 */
function showPreview(el, partial, matches) {
  if (matches.length === 0) { closePreview(); return; }

  const rect = el.getBoundingClientRect();

  // Reuse existing dropdown if it's already anchored to this element
  if (!previewDropdown || previewTarget !== el) {
    closePreview();
    const drop = document.createElement('div');
    drop.id = 'lf-preview';
    Object.assign(drop.style, {
      all: 'initial',
      display: 'block',
      color: '#fff',
      position: 'fixed',
      zIndex: '2147483647',
      background: '#1c1c1e',
      border: '1px solid rgba(255,255,255,0.12)',
      borderRadius: '10px',
      boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
      overflow: 'hidden',
      fontFamily: 'system-ui, -apple-system, sans-serif',
      minWidth: '260px',
      maxWidth: Math.max(rect.width, 280) + 'px',
    });
    document.documentElement.appendChild(drop);
    previewDropdown = drop;
    previewTarget = el;
  }

  // Position just below the input; clamp to viewport after paint
  previewDropdown.style.top = rect.bottom + 6 + 'px';
  previewDropdown.style.left = rect.left + 'px';
  requestAnimationFrame(() => {
    if (!previewDropdown) return;
    const dr = previewDropdown.getBoundingClientRect();
    if (dr.right > window.innerWidth - 8) {
      previewDropdown.style.left = Math.max(8, window.innerWidth - dr.width - 8) + 'px';
    }
    if (dr.bottom > window.innerHeight - 8) {
      previewDropdown.style.top = rect.top - dr.height - 6 + 'px';
    }
  });

  previewDropdown.innerHTML = '';
  previewItems = [];

  // Typing indicator header
  const header = document.createElement('div');
  header.textContent = '//+' + partial + '…';
  Object.assign(header.style, {
    padding: '7px 12px 5px',
    fontSize: '10px',
    fontFamily: 'monospace',
    color: 'rgba(255,255,255,0.28)',
    letterSpacing: '0.4px',
    borderBottom: '1px solid rgba(255,255,255,0.06)',
  });
  previewDropdown.appendChild(header);

  matches.slice(0, 6).forEach(([keyword, expansion], i) => {
    const row = document.createElement('div');
    Object.assign(row.style, {
      display: 'flex',
      alignItems: 'center',
      gap: '10px',
      padding: '8px 12px',
      cursor: 'pointer',
      transition: 'background 0.1s',
    });

    // Keyword with typed prefix bolded, untyped suffix dimmed
    const kw = document.createElement('span');
    kw.style.cssText = 'font-family:monospace;font-size:12px;flex-shrink:0;';
    kw.innerHTML =
      '<span style="color:#a5b4fc;font-weight:600">//+' + escapeHtml(partial) + '</span>' +
      '<span style="color:rgba(165,180,252,0.4)">' + escapeHtml(keyword.slice(partial.length)) + '</span>';

    const arrow = document.createElement('span');
    arrow.textContent = '→';
    arrow.style.cssText = 'color:rgba(255,255,255,0.18);font-size:11px;flex-shrink:0;';

    const exp = document.createElement('span');
    exp.textContent = expansion;
    Object.assign(exp.style, {
      fontSize: '12px',
      color: 'rgba(255,255,255,0.52)',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
      flex: '1',
    });

    row.append(kw, arrow, exp);
    row.addEventListener('mouseenter', () => setPreviewSelected(i));
    // mousedown fires before blur, preventing the input from losing focus
    row.addEventListener('mousedown', (e) => { e.preventDefault(); selectPreviewItem(i, el); });
    previewDropdown.appendChild(row);
    previewItems.push({ el: row, keyword, expansion });
  });

  const footer = document.createElement('div');
  Object.assign(footer.style, {
    padding: '5px 12px 6px',
    fontSize: '10px',
    color: 'rgba(255,255,255,0.18)',
    borderTop: '1px solid rgba(255,255,255,0.06)',
    display: 'flex',
    gap: '14px',
  });
  footer.innerHTML = '<span>↑↓ navigate</span><span>Tab / ↵ expand</span><span>Esc dismiss</span>';
  previewDropdown.appendChild(footer);

  setPreviewSelected(0);
}

function setPreviewSelected(i) {
  previewIndex = i;
  previewItems.forEach(({ el: row }, idx) => {
    row.style.background = idx === i ? 'rgba(99,102,241,0.18)' : '';
  });
}

/**
 * Expand the preview-selected item into the target element.
 * Replaces the partial trigger (whatever was typed so far) with the full expansion.
 * @param {number} i
 * @param {HTMLInputElement|HTMLTextAreaElement} el
 */
function selectPreviewItem(i, el) {
  const item = previewItems[i];
  if (!item) return;
  closePreview();

  if (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA') return;

  const cursor = el.selectionStart ?? el.value.length;
  const textBefore = el.value.slice(0, cursor);
  const match = textBefore.match(PARTIAL_TRIGGER_RE);
  if (!match) return;

  const triggerWithPrefix = '//+' + match[1]; // e.g. "//+g" or "//+"
  const newBefore = textBefore.slice(0, textBefore.length - triggerWithPrefix.length) + item.expansion;
  lastExpansion = { el, originalValue: el.value, originalCursor: cursor, timestamp: Date.now() };
  el.value = newBefore + el.value.slice(cursor);
  const pos = newBefore.length;
  el.setSelectionRange(pos, pos);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  showTooltip(el);
}

/** @param {string} str */
function escapeHtml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Single input listener: handles Space expansion AND preview updates.
// isTrusted guard prevents re-entry from the synthetic events we dispatch.
document.addEventListener('input', (e) => {
  if (isReplacing) return;
  if (!enabled) { closePreview(); return; }
  const el = e.target;
  if (!el || el.type === 'password') return;
  if (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA') return;

  const cursor = el.selectionStart ?? el.value.length;
  const textBefore = el.value.slice(0, cursor);

  // Full trigger with trailing space → expand immediately
  const fullMatch = textBefore.match(TRIGGER_RE);
  if (fullMatch) {
    const keyword = fullMatch[1];
    if (shortcuts[keyword] !== undefined) {
      closePreview();
      replaceInInput(el, keyword, shortcuts[keyword], false);
      return;
    }
  }

  // Partial trigger → update preview
  const partialMatch = textBefore.match(PARTIAL_TRIGGER_RE);
  if (!partialMatch) { closePreview(); return; }

  const partial = partialMatch[1];
  const matches = Object.entries(shortcuts).filter(([k]) => k.startsWith(partial));
  showPreview(el, partial, matches);
}, true);

// Preview keyboard navigation — registered in capture phase, fires before expansion handler
document.addEventListener('keydown', (e) => {
  if (!previewDropdown || !previewTarget) return;

  if (e.key === 'Escape') {
    e.stopPropagation();
    closePreview();
    return;
  }
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    setPreviewSelected(Math.min(previewIndex + 1, previewItems.length - 1));
    return;
  }
  if (e.key === 'ArrowUp') {
    e.preventDefault();
    setPreviewSelected(Math.max(previewIndex - 1, 0));
    return;
  }
  if (e.key === 'Tab' || e.key === 'Enter') {
    if (previewItems.length > 0) {
      e.preventDefault();
      e.stopPropagation();
      selectPreviewItem(previewIndex, previewTarget);
      return;
    }
  }
  // Space: close preview; the existing Space handler will run expansion if trigger is complete
  if (e.key === ' ') closePreview();
}, true);

// Close preview when the input loses focus (delay so mousedown on a row fires first)
document.addEventListener('focusout', () => {
  setTimeout(() => {
    if (previewDropdown && document.activeElement !== previewTarget) closePreview();
  }, 150);
}, true);

// ─── Undo Support ─────────────────────────────────────────────────────────────

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'z' && lastExpansion) {
    const { el, originalValue, originalCursor, timestamp, isContentEditable } = lastExpansion;
    if (Date.now() - timestamp > 3000) return;

    e.preventDefault();
    e.stopPropagation();

    if (isContentEditable) {
      el.innerHTML = originalValue;
    } else {
      el.value = originalValue;
      el.setSelectionRange(originalCursor, originalCursor);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }

    lastExpansion = null;
  }
}, true);

// ─── Keyboard Listeners for Expansion ────────────────────────────────────────

document.addEventListener('keydown', (e) => {
  // Command palette shortcut
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'K') {
    e.preventDefault();
    togglePalette();
    return;
  }

  if (!enabled) return;
  // Space expansion for INPUT/TEXTAREA is handled in the `input` event listener.
  // This keydown handler only handles Enter (which must preventDefault before the char is inserted)
  // and Space for contenteditable (which doesn't fire a reliable input event for our purposes).
  if (e.key !== ' ' && e.key !== 'Enter') return;

  const el = e.target;
  if (!el) return;

  if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
    if (el.type === 'password') return;
    if (e.key === 'Enter') {
      if (tryExpandInput(el, true)) {
        e.preventDefault();
        closePreview();
      }
    }
    // Space is handled by the input event listener — no action needed here.
  } else if (el.isContentEditable || el.getAttribute('contenteditable') === 'true') {
    if (e.key === ' ') {
      setTimeout(() => tryExpandContentEditable(el, false), 0);
    } else if (e.key === 'Enter') {
      if (tryExpandContentEditable(el, true)) {
        e.preventDefault();
        closePreview();
      }
    }
  }
}, true);

// Track last focused input for command palette
document.addEventListener('focusin', (e) => {
  const el = e.target;
  if (!el) return;
  if (
    el.tagName === 'INPUT' ||
    el.tagName === 'TEXTAREA' ||
    el.isContentEditable ||
    el.getAttribute('contenteditable') === 'true'
  ) {
    if (el.type !== 'password') lastFocusedInput = el;
  }
}, true);

// ─── Command Palette ──────────────────────────────────────────────────────────

function togglePalette() {
  if (paletteOverlay) {
    closePalette();
  } else {
    openPalette();
  }
}

function openPalette() {
  if (paletteOverlay) return;

  const overlay = document.createElement('div');
  overlay.id = 'lf-palette-overlay';
  Object.assign(overlay.style, {
    position: 'fixed',
    inset: '0',
    background: 'rgba(0,0,0,0.5)',
    zIndex: '2147483646',
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'center',
    paddingTop: '15vh',
    backdropFilter: 'blur(4px)',
  });

  const panel = document.createElement('div');
  Object.assign(panel.style, {
    width: '560px',
    maxWidth: '90vw',
    background: '#1c1c1e',
    borderRadius: '14px',
    boxShadow: '0 24px 80px rgba(0,0,0,0.6)',
    overflow: 'hidden',
    fontFamily: 'system-ui, -apple-system, sans-serif',
    color: '#fff',
  });

  const searchWrapper = document.createElement('div');
  Object.assign(searchWrapper.style, {
    display: 'flex',
    alignItems: 'center',
    padding: '14px 16px',
    borderBottom: '1px solid rgba(255,255,255,0.08)',
    gap: '10px',
  });

  const searchIcon = document.createElement('span');
  searchIcon.textContent = '⌕';
  searchIcon.style.cssText = 'font-size:18px;opacity:0.5;flex-shrink:0;';

  const searchInput = document.createElement('input');
  searchInput.type = 'text';
  searchInput.placeholder = 'Search shortcuts…';
  Object.assign(searchInput.style, {
    flex: '1',
    background: 'none',
    border: 'none',
    outline: 'none',
    color: '#fff',
    fontSize: '16px',
  });

  searchWrapper.append(searchIcon, searchInput);

  const list = document.createElement('div');
  Object.assign(list.style, {
    maxHeight: '360px',
    overflowY: 'auto',
    padding: '6px 0',
  });

  const footer = document.createElement('div');
  Object.assign(footer.style, {
    padding: '8px 16px',
    fontSize: '11px',
    color: 'rgba(255,255,255,0.3)',
    borderTop: '1px solid rgba(255,255,255,0.06)',
    display: 'flex',
    gap: '16px',
  });
  footer.innerHTML = '<span>↑↓ navigate</span><span>↵ paste</span><span>Esc close</span>';

  panel.append(searchWrapper, list, footer);
  overlay.appendChild(panel);
  document.body.appendChild(overlay);
  paletteOverlay = overlay;

  let selectedIndex = 0;
  let visibleItems = [];

  function renderList(query) {
    list.innerHTML = '';
    visibleItems = [];
    selectedIndex = 0;

    const allEntries = Object.entries(shortcuts);
    const filtered = query
      ? allEntries.filter(([k, v]) =>
          fuzzyMatch(query.toLowerCase(), k.toLowerCase()) ||
          fuzzyMatch(query.toLowerCase(), v.toLowerCase())
        )
      : allEntries;

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.textContent = 'No shortcuts found';
      Object.assign(empty.style, { padding: '20px', textAlign: 'center', opacity: '0.4', fontSize: '14px' });
      list.appendChild(empty);
      return;
    }

    filtered.forEach(([keyword, expansion], i) => {
      const item = document.createElement('div');
      Object.assign(item.style, {
        display: 'flex',
        alignItems: 'center',
        padding: '10px 16px',
        cursor: 'pointer',
        gap: '12px',
        transition: 'background 0.1s',
        borderRadius: '6px',
        margin: '0 6px',
      });

      const trigger = document.createElement('span');
      trigger.textContent = '//+' + keyword;
      Object.assign(trigger.style, {
        fontFamily: 'monospace',
        fontSize: '13px',
        background: 'rgba(99,102,241,0.25)',
        color: '#a5b4fc',
        padding: '2px 7px',
        borderRadius: '4px',
        flexShrink: '0',
      });

      const arrow = document.createElement('span');
      arrow.textContent = '→';
      arrow.style.cssText = 'opacity:0.3;flex-shrink:0;';

      const exp = document.createElement('span');
      exp.textContent = expansion;
      Object.assign(exp.style, {
        fontSize: '13px',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        opacity: '0.8',
      });

      item.append(trigger, arrow, exp);
      item.addEventListener('mouseenter', () => setSelected(i));
      item.addEventListener('click', () => pasteExpansion(expansion));
      list.appendChild(item);
      visibleItems.push({ el: item, expansion });
    });

    setSelected(0);
  }

  function setSelected(i) {
    visibleItems.forEach(({ el: item }, idx) => {
      item.style.background = idx === i ? 'rgba(255,255,255,0.08)' : '';
    });
    selectedIndex = i;
    if (visibleItems[i]) visibleItems[i].el.scrollIntoView({ block: 'nearest' });
  }

  function pasteExpansion(expansion) {
    closePalette();
    if (!lastFocusedInput) return;
    const target = lastFocusedInput;
    target.focus();
    if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') {
      const cursor = target.selectionStart ?? target.value.length;
      const before = target.value.slice(0, cursor);
      const after = target.value.slice(cursor);
      target.value = before + expansion + after;
      const pos = cursor + expansion.length;
      target.setSelectionRange(pos, pos);
      target.dispatchEvent(new Event('input', { bubbles: true }));
      target.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      document.execCommand('insertText', false, expansion);
    }
  }

  searchInput.addEventListener('input', () => renderList(searchInput.value));

  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); closePalette(); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); setSelected(Math.min(selectedIndex + 1, visibleItems.length - 1)); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); setSelected(Math.max(selectedIndex - 1, 0)); return; }
    if (e.key === 'Enter' && visibleItems[selectedIndex]) {
      e.preventDefault();
      pasteExpansion(visibleItems[selectedIndex].expansion);
    }
  });

  overlay.addEventListener('click', (e) => { if (e.target === overlay) closePalette(); });

  renderList('');
  // Delay focus so it doesn't fire the focusin tracker
  setTimeout(() => searchInput.focus(), 50);
}

function closePalette() {
  if (paletteOverlay) {
    paletteOverlay.remove();
    paletteOverlay = null;
  }
}

/**
 * Simple fuzzy match: every character in `needle` appears in `haystack` in order.
 * @param {string} needle
 * @param {string} haystack
 */
function fuzzyMatch(needle, haystack) {
  let ni = 0;
  for (let hi = 0; hi < haystack.length && ni < needle.length; hi++) {
    if (haystack[hi] === needle[ni]) ni++;
  }
  return ni === needle.length;
}
