/** Service worker — seeds default shortcuts and enabled state on first install. */

const DEFAULT_SHORTCUTS = {
  gh: 'https://github.com',
  lnk: 'https://linkedin.com',
  mail: 'hello@example.com',
};

// Seed defaults on any install/update, but never overwrite data the user has saved.
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(['linkflow_shortcuts', 'linkflow_enabled'], (result) => {
    const updates = {};
    if (!result.linkflow_shortcuts) updates.linkflow_shortcuts = DEFAULT_SHORTCUTS;
    if (result.linkflow_enabled === undefined) updates.linkflow_enabled = true;
    if (Object.keys(updates).length > 0) chrome.storage.local.set(updates);
  });
});
