chrome.action.onClicked.addListener(async tab => {
  const url = chrome.runtime.getURL("index.html");
  const existing = (await chrome.tabs.query({ windowId: tab.windowId })).find(page => page.url === url);
  if (existing) await chrome.tabs.update(existing.id, { active: true });
  else await chrome.tabs.create({ url, windowId: tab.windowId });
});
