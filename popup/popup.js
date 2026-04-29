/** Popup — toggle on/off state and show shortcut count. */

const toggle = document.getElementById('toggle');
const statusDot = document.getElementById('status-dot');
const statusText = document.getElementById('status-text');
const shortcutCount = document.getElementById('shortcut-count');
const btnSettings = document.getElementById('btn-settings');

chrome.storage.local.get(['linkflow_enabled', 'linkflow_shortcuts'], (result) => {
  const isEnabled = result.linkflow_enabled !== false;
  const count = Object.keys(result.linkflow_shortcuts || {}).length;
  toggle.checked = isEnabled;
  updateUI(isEnabled, count);
});

toggle.addEventListener('change', () => {
  chrome.storage.local.set({ linkflow_enabled: toggle.checked });
  chrome.storage.local.get('linkflow_shortcuts', (result) => {
    updateUI(toggle.checked, Object.keys(result.linkflow_shortcuts || {}).length);
  });
});

btnSettings.addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
});

/**
 * @param {boolean} isEnabled
 * @param {number} count
 */
function updateUI(isEnabled, count) {
  statusDot.classList.toggle('on', isEnabled);
  statusText.textContent = isEnabled ? 'Enabled' : 'Disabled';
  shortcutCount.textContent = count === 1 ? '1 shortcut active' : `${count} shortcuts active`;
}
