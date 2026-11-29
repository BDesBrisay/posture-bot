// A separate window keeps tracking when the user dismisses the toolbar menu.
let opening;
async function openCompanion() {
  const url = chrome.runtime.getURL('index.html');
  const [existing] = await chrome.runtime.getContexts({ contextTypes: ['TAB'], documentUrls: [url] });
  if (existing) {
    await chrome.windows.update(existing.windowId, { focused: true });
    await chrome.tabs.update(existing.tabId, { active: true });
  } else {
    await chrome.windows.create({ url, type: 'popup', width: 690, height: 810, focused: true });
  }
}

chrome.action.onClicked.addListener(() => {
  opening ??= openCompanion().finally(() => { opening = undefined; });
});
