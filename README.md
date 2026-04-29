# ⚡ LinkFlow

**A privacy-first, open-source text expander browser extension.**  
Type a short trigger like `//+gh` in any text field on any website — LinkFlow instantly replaces it with the full expansion you defined.

> All data stays 100% local via `chrome.storage.local`. No servers, no telemetry, no accounts.

---

## Features

- **Instant expansion** — type `//+trigger` + `Space` or `Enter` to expand
- **Works everywhere** — any `<input>`, `<textarea>`, or `contenteditable` on any site
- **Live autocomplete preview** — a dropdown shows matching shortcuts as you type `//+`
- **Options dashboard** — add, edit, delete, search, and sort shortcuts in a clean UI
- **Import / Export** — back up your shortcuts as JSON or share them with a teammate
- **Quick toggle** — enable or disable the extension from the popup without opening settings
- **Command palette** — press `Ctrl+Shift+K` (or `Cmd+Shift+K`) anywhere to fuzzy-search and paste any shortcut
- **Undo support** — `Ctrl+Z` within 3 seconds restores the pre-expansion text
- **Framework-compatible** — dispatches synthetic `input`/`change` events so React, Vue, and Angular inputs register the change
- **iFrame support** — runs inside embedded editors and iframes via `all_frames: true`
- **No build step** — plain ES2020 JavaScript, load directly as unpacked

---

## Quick Start

### 1. Clone the repo

```bash
git clone https://github.com/arnavkumargupta777/linkFlow.git
cd linkFlow
```

### 2. Load in Chrome

1. Open **Chrome** and navigate to `chrome://extensions`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked**
4. Select the `linkFlow` folder you just cloned

The extension is now active. You'll see the ⚡ icon in your toolbar.

### 3. Try it out

Click the ⚡ toolbar icon → **Open Settings**, or navigate to the extension's options page.

Three example shortcuts are pre-loaded:

| Trigger | Expansion |
|---|---|
| `//+gh` | `https://github.com` |
| `//+lnk` | `https://linkedin.com` |
| `//+mail` | `hello@example.com` |

Open any webpage with a text input (Google search, a new GitHub issue, Notion, etc.) and type `//+gh ` — it expands to `https://github.com` instantly.

---

## How Expansion Works

1. Type `//+` — a live autocomplete dropdown appears showing all matching shortcuts
2. Keep typing to narrow it down, or use `↑`/`↓` to navigate
3. Press `Tab` or `Enter` to expand immediately from the dropdown
4. — OR — finish typing the full trigger + `Space` to expand automatically

```
//+gh         →  dropdown shows: //+gh → https://github.com
//+gh[Space]  →  https://github.com
```

### Keyboard shortcuts

| Keys | Action |
|---|---|
| `Space` / `Enter` after trigger | Expand shortcut |
| `Tab` / `Enter` in dropdown | Select and expand |
| `↑` / `↓` in dropdown | Navigate dropdown |
| `Esc` | Dismiss dropdown |
| `Ctrl+Z` / `Cmd+Z` | Undo expansion (within 3 s) |
| `Ctrl+Shift+K` / `Cmd+Shift+K` | Open command palette |

---

## Project Structure

```
linkFlow/
├── manifest.json        # Manifest V3 — permissions, content script, service worker
├── background.js        # Service worker — seeds default shortcuts on first install
├── content.js           # Text expansion engine, preview dropdown, command palette
├── popup/
│   ├── popup.html       # Quick-toggle popup (~280px)
│   ├── popup.js
│   └── popup.css
├── options/
│   ├── options.html     # Full settings dashboard
│   ├── options.js       # CRUD, search, sort, import/export, toast notifications
│   └── options.css
└── icons/
    ├── icon16.png
    ├── icon48.png
    └── icon128.png
```

---

## Import & Export

**Export:** In the Options dashboard → click **↓ Export** → saves `linkflow-shortcuts.json`.

**Import:** Click **↑ Import** → select a `.json` file → choose to **merge** (keep existing + add new) or **overwrite** (replace all).

Expected format:

```json
{
  "linkflow_shortcuts": {
    "gh":   "https://github.com",
    "lnk":  "https://linkedin.com",
    "mail": "hello@example.com"
  }
}
```

---

## Browser Compatibility

| Browser | Status |
|---|---|
| Chrome 109+ | ✅ Fully supported |
| Edge (Chromium) | ✅ Should work — load as unpacked |
| Firefox | ❌ Uses Manifest V3; Firefox support is partial |
| Safari | ❌ Not supported |

---

## Contributing

Pull requests are welcome! Here's how to get started:

1. Fork the repo and clone your fork
2. Load the extension unpacked from your fork directory (see Quick Start)
3. Make changes — no build step needed, just reload the extension after edits
4. Test on a few different sites (simple textarea, Google Search, a React app like Notion)
5. Open a PR with a clear description of what changed and why

### Good first issues

- Support for multi-line expansions (newlines in the expansion text)
- Date/time placeholders (e.g. `{{date}}` expands to today's date)
- Per-site enable/disable rules
- Sync shortcuts across devices via `chrome.storage.sync`

---

## License

[MIT](LICENSE) — free to use, modify, and distribute.

---

<p align="center">
  Built with zero dependencies · Privacy-first · Open source
</p>
