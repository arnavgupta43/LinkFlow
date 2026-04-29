/** Options page — CRUD, search, sort, import/export, toast notifications, live test area. */

// ─── Storage Keys ─────────────────────────────────────────────────────────────

const KEY_SHORTCUTS = 'linkflow_shortcuts';
const KEY_ENABLED   = 'linkflow_enabled';
const STORAGE_WARN  = 4 * 1024 * 1024 * 0.85;

// ─── DOM ──────────────────────────────────────────────────────────────────────

const globalToggle   = document.getElementById('global-toggle');
const toggleLabel    = document.getElementById('toggle-label');
const countBadge     = document.getElementById('count-badge');
const inputTrigger   = document.getElementById('input-trigger');
const inputExpansion = document.getElementById('input-expansion');
const btnAdd         = document.getElementById('btn-add');
const btnClearForm   = document.getElementById('btn-clear-form');
const errorTrigger   = document.getElementById('error-trigger');
const errorExpansion = document.getElementById('error-expansion');
const shortcutsBody  = document.getElementById('shortcuts-body');
const btnExport      = document.getElementById('btn-export');
const btnImport      = document.getElementById('btn-import');
const fileImport     = document.getElementById('file-import');
const storageWarning = document.getElementById('storage-warning');
const testArea       = document.getElementById('test-area');
const searchInput    = document.getElementById('search-input');
const emptyState     = document.getElementById('empty-state');
const noResultsState = document.getElementById('no-results-state');
const tableWrap      = document.getElementById('table-wrap');
const toastContainer = document.getElementById('toast-container');

// ─── State ────────────────────────────────────────────────────────────────────

/** @type {Record<string, string>} */
let shortcuts = {};
let searchQuery = '';
let sortCol = 'trigger';
let sortAsc = true;

// ─── Init ─────────────────────────────────────────────────────────────────────

chrome.storage.local.get([KEY_SHORTCUTS, KEY_ENABLED], (result) => {
  shortcuts = result[KEY_SHORTCUTS] || {};
  globalToggle.checked = result[KEY_ENABLED] !== false;
  updateToggleLabel();
  renderTable();
});

chrome.storage.onChanged.addListener((changes) => {
  if (changes[KEY_SHORTCUTS]) { shortcuts = changes[KEY_SHORTCUTS].newValue || {}; renderTable(); }
  if (changes[KEY_ENABLED])   { globalToggle.checked = changes[KEY_ENABLED].newValue !== false; updateToggleLabel(); }
});

// ─── Global Toggle ────────────────────────────────────────────────────────────

globalToggle.addEventListener('change', () => {
  chrome.storage.local.set({ [KEY_ENABLED]: globalToggle.checked });
  updateToggleLabel();
  toast(globalToggle.checked ? '✓ LinkFlow enabled' : 'LinkFlow disabled', globalToggle.checked ? 'success' : 'info');
});

function updateToggleLabel() {
  const on = globalToggle.checked;
  toggleLabel.textContent = on ? 'Enabled' : 'Disabled';
  toggleLabel.style.color = on ? 'var(--success)' : 'var(--text-muted)';
}

// ─── Add Shortcut ─────────────────────────────────────────────────────────────

btnAdd.addEventListener('click', addShortcut);
btnClearForm.addEventListener('click', clearForm);

inputTrigger.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') inputExpansion.focus();
  if (e.key === 'Escape') clearForm();
});
inputExpansion.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') addShortcut();
  if (e.key === 'Escape') clearForm();
});

function addShortcut() {
  clearErrors();

  let keyword = inputTrigger.value.trim();
  const expansion = inputExpansion.value.trim();
  if (keyword.startsWith('//+')) keyword = keyword.slice(3);

  let valid = true;
  if (!keyword || !/^\w+$/.test(keyword)) {
    errorTrigger.textContent = 'Must be letters, digits or underscores only.';
    inputTrigger.focus();
    valid = false;
  }
  if (!expansion) {
    errorExpansion.textContent = 'Expansion cannot be empty.';
    if (valid) inputExpansion.focus();
    valid = false;
  }
  if (!valid) return;

  const isNew = shortcuts[keyword] === undefined;
  shortcuts[keyword] = expansion;
  saveShortcuts(() => {
    clearForm();
    renderTable();
    toast(isNew ? `✓ Added  //+${keyword}` : `✓ Updated  //+${keyword}`, 'success');
  });
}

function clearForm() {
  inputTrigger.value = '';
  inputExpansion.value = '';
  clearErrors();
  inputTrigger.focus();
}

// ─── Save ─────────────────────────────────────────────────────────────────────

function saveShortcuts(callback) {
  chrome.storage.local.set({ [KEY_SHORTCUTS]: shortcuts }, () => {
    checkStorageQuota();
    if (callback) callback();
  });
}

function checkStorageQuota() {
  chrome.storage.local.getBytesInUse(null, (bytes) => {
    storageWarning.classList.toggle('hidden', bytes < STORAGE_WARN);
  });
}

// ─── Search & Sort ────────────────────────────────────────────────────────────

searchInput.addEventListener('input', () => {
  searchQuery = searchInput.value.trim().toLowerCase();
  renderTable();
});

document.querySelectorAll('.sortable').forEach((th) => {
  th.addEventListener('click', () => {
    const col = th.dataset.col;
    if (sortCol === col) {
      sortAsc = !sortAsc;
    } else {
      sortCol = col;
      sortAsc = true;
    }
    renderTable();
  });
});

// ─── Render Table ─────────────────────────────────────────────────────────────

function renderTable() {
  shortcutsBody.innerHTML = '';

  const total = Object.keys(shortcuts).length;
  countBadge.textContent = total === 1 ? '1 shortcut' : `${total} shortcuts`;

  let entries = Object.entries(shortcuts);

  // Update sort icons
  document.getElementById('sort-trigger').className    = 'sort-icon' + (sortCol === 'trigger'   ? ' active' : '');
  document.getElementById('sort-expansion').className  = 'sort-icon' + (sortCol === 'expansion' ? ' active' : '');
  document.getElementById('sort-trigger').textContent    = sortCol === 'trigger'   ? (sortAsc ? '↑' : '↓') : '↕';
  document.getElementById('sort-expansion').textContent  = sortCol === 'expansion' ? (sortAsc ? '↑' : '↓') : '↕';

  // Sort
  entries.sort(([ak, av], [bk, bv]) => {
    const a = sortCol === 'trigger' ? ak : av;
    const b = sortCol === 'trigger' ? bk : bv;
    return sortAsc ? a.localeCompare(b) : b.localeCompare(a);
  });

  // Filter
  const filtered = searchQuery
    ? entries.filter(([k, v]) => k.includes(searchQuery) || v.toLowerCase().includes(searchQuery))
    : entries;

  // States
  const hasShortcuts = total > 0;
  const hasResults   = filtered.length > 0;

  emptyState.classList.toggle('hidden', hasShortcuts);
  noResultsState.classList.toggle('hidden', !hasShortcuts || hasResults);
  tableWrap.classList.toggle('hidden', !hasResults);

  filtered.forEach(([keyword, expansion]) => {
    shortcutsBody.appendChild(buildRow(keyword, expansion));
  });
}

/**
 * Build a read-only table row.
 * @param {string} keyword
 * @param {string} expansion
 */
function buildRow(keyword, expansion) {
  const tr = document.createElement('tr');
  tr.dataset.keyword = keyword;

  // Trigger cell
  const tdTrigger = document.createElement('td');
  const triggerCell = document.createElement('div');
  triggerCell.className = 'trigger-cell';
  const badge = document.createElement('span');
  badge.className = 'trigger-badge';
  badge.textContent = '//+' + keyword;
  triggerCell.appendChild(badge);
  tdTrigger.appendChild(triggerCell);

  // Expansion cell
  const tdExpansion = document.createElement('td');
  const expansionCell = document.createElement('div');
  expansionCell.className = 'expansion-cell';

  const expText = document.createElement('span');
  expText.className = 'expansion-text';
  expText.title = expansion;
  expText.textContent = expansion;

  const btnCopy = document.createElement('button');
  btnCopy.className = 'btn-icon';
  btnCopy.title = 'Copy expansion';
  btnCopy.textContent = '⎘';
  btnCopy.addEventListener('click', () => copyExpansion(btnCopy, expansion));

  expansionCell.append(expText, btnCopy);
  tdExpansion.appendChild(expansionCell);

  // Actions cell
  const tdActions = document.createElement('td');
  tdActions.className = 'col-actions';

  const btnEdit = document.createElement('button');
  btnEdit.className = 'btn btn-edit';
  btnEdit.textContent = 'Edit';
  btnEdit.addEventListener('click', () => makeRowEditable(tr, keyword, expansion));

  const btnDel = document.createElement('button');
  btnDel.className = 'btn btn-danger';
  btnDel.textContent = 'Delete';
  btnDel.addEventListener('click', () => deleteShortcut(tr, keyword));

  tdActions.append(btnEdit, btnDel);
  tr.append(tdTrigger, tdExpansion, tdActions);
  return tr;
}

// ─── Copy to Clipboard ────────────────────────────────────────────────────────

function copyExpansion(btn, text) {
  navigator.clipboard.writeText(text).then(() => {
    btn.textContent = '✓';
    btn.classList.add('copied');
    setTimeout(() => {
      btn.textContent = '⎘';
      btn.classList.remove('copied');
    }, 1500);
  });
}

// ─── Inline Edit ──────────────────────────────────────────────────────────────

function makeRowEditable(tr, keyword, expansion) {
  tr.innerHTML = '';

  const tdTrigger = document.createElement('td');
  const editTrigger = document.createElement('input');
  editTrigger.type = 'text';
  editTrigger.className = 'edit-input';
  editTrigger.value = keyword;
  editTrigger.placeholder = 'trigger';
  tdTrigger.appendChild(editTrigger);

  const tdExpansion = document.createElement('td');
  const editExpansion = document.createElement('input');
  editExpansion.type = 'text';
  editExpansion.className = 'edit-input';
  editExpansion.value = expansion;
  editExpansion.placeholder = 'expansion';
  editExpansion.style.fontFamily = 'inherit';
  tdExpansion.appendChild(editExpansion);

  const tdActions = document.createElement('td');
  tdActions.className = 'col-actions';

  const btnSave = document.createElement('button');
  btnSave.className = 'btn btn-primary';
  btnSave.style.cssText = 'padding:4px 12px;font-size:12px;';
  btnSave.textContent = 'Save';

  const btnCancel = document.createElement('button');
  btnCancel.className = 'btn btn-secondary';
  btnCancel.style.cssText = 'padding:4px 10px;font-size:12px;';
  btnCancel.textContent = 'Cancel';

  const save = () => {
    let newKeyword = editTrigger.value.trim();
    if (newKeyword.startsWith('//+')) newKeyword = newKeyword.slice(3);
    const newExpansion = editExpansion.value.trim();
    if (!newKeyword || !newExpansion) return;
    if (newKeyword !== keyword) delete shortcuts[keyword];
    shortcuts[newKeyword] = newExpansion;
    saveShortcuts(() => {
      renderTable();
      toast(`✓ Updated  //+${newKeyword}`, 'success');
    });
  };

  btnSave.addEventListener('click', save);
  btnCancel.addEventListener('click', renderTable);
  editExpansion.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') save();
    if (e.key === 'Escape') renderTable();
  });
  editTrigger.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') editExpansion.focus();
    if (e.key === 'Escape') renderTable();
  });

  tdActions.append(btnSave, ' ', btnCancel);
  tr.append(tdTrigger, tdExpansion, tdActions);
  editTrigger.focus();
  editTrigger.select();
}

// ─── Delete ───────────────────────────────────────────────────────────────────

function deleteShortcut(tr, keyword) {
  tr.classList.add('row-removing');
  tr.addEventListener('animationend', () => {
    delete shortcuts[keyword];
    saveShortcuts(() => {
      renderTable();
      toast(`Deleted  //+${keyword}`, 'info');
    });
  }, { once: true });
}

// ─── Export ───────────────────────────────────────────────────────────────────

btnExport.addEventListener('click', () => {
  const data = { linkflow_shortcuts: shortcuts };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url;
  a.download = 'linkflow-shortcuts.json';
  a.click();
  URL.revokeObjectURL(url);
  toast(`✓ Exported ${Object.keys(shortcuts).length} shortcuts`, 'success');
});

// ─── Import ───────────────────────────────────────────────────────────────────

btnImport.addEventListener('click', () => fileImport.click());

fileImport.addEventListener('change', () => {
  const file = fileImport.files[0];
  if (!file) return;
  fileImport.value = '';

  const reader = new FileReader();
  reader.onload = (e) => {
    let parsed;
    try { parsed = JSON.parse(e.target.result); }
    catch { toast('Invalid JSON file.', 'error'); return; }

    const imported = parsed.linkflow_shortcuts || parsed;
    if (typeof imported !== 'object' || Array.isArray(imported)) {
      toast('Unexpected format. Expected { trigger: expansion } pairs.', 'error');
      return;
    }

    const count = Object.keys(imported).length;
    const action = confirm(
      `Import ${count} shortcut(s) from "${file.name}"?\n\nOK = Merge with existing\nCancel = Overwrite all`
    );

    if (action) {
      shortcuts = { ...shortcuts, ...imported };
    } else {
      if (!confirm('This will replace ALL existing shortcuts. Continue?')) return;
      shortcuts = imported;
    }

    saveShortcuts(() => {
      renderTable();
      toast(`✓ Imported ${count} shortcut(s)`, 'success');
    });
  };
  reader.readAsText(file);
});

// ─── Toast ────────────────────────────────────────────────────────────────────

/**
 * Show a brief notification.
 * @param {string} message
 * @param {'success'|'error'|'info'} type
 * @param {number} [duration]
 */
function toast(message, type = 'info', duration = 2800) {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  toastContainer.appendChild(el);

  setTimeout(() => {
    el.classList.add('out');
    el.addEventListener('animationend', () => el.remove(), { once: true });
  }, duration);
}

// ─── Validation Helpers ───────────────────────────────────────────────────────

function clearErrors() {
  errorTrigger.textContent   = '';
  errorExpansion.textContent = '';
}

// ─── Test Area ────────────────────────────────────────────────────────────────

const TRIGGER_RE_SPACE = /\/\/\+(\w+) $/;
const TRIGGER_RE_ENTER = /\/\/\+(\w+)$/;

testArea.addEventListener('keydown', (e) => {
  if (e.key === ' ') {
    setTimeout(() => tryExpandTestArea(false), 0);
  } else if (e.key === 'Enter') {
    const before = testArea.value.slice(0, testArea.selectionStart);
    if (TRIGGER_RE_ENTER.test(before)) {
      e.preventDefault();
      tryExpandTestArea(true);
    }
  }
});

function tryExpandTestArea(isEnter) {
  const cursor = testArea.selectionStart ?? testArea.value.length;
  const before = testArea.value.slice(0, cursor);
  const re = isEnter ? TRIGGER_RE_ENTER : TRIGGER_RE_SPACE;
  const match = before.match(re);
  if (!match) return;

  const keyword = match[1];
  const expansion = shortcuts[keyword];
  if (expansion === undefined) return;

  const trigger = '//+' + keyword + (isEnter ? '' : ' ');
  const newBefore = before.slice(0, before.length - trigger.length) + expansion;
  testArea.value = newBefore + testArea.value.slice(cursor);
  const pos = newBefore.length;
  testArea.setSelectionRange(pos, pos);
}
