const setName = document.getElementById("setName");
const result = document.getElementById("result");
const retry = document.getElementById("retry");
const defaultName = new Date().toLocaleString("ja-JP") + " のタブ";
const id = "set-" + location.hash.slice(1);
let receiverWindow;
let pending = Promise.resolve();
setName.value = defaultName;

// Serialize refreshes so a burst of native attach events cannot overwrite an earlier batch.
async function saveWindow() {
  const pages = await chrome.tabs.query({windowId:receiverWindow});
  const stored = (await chrome.storage.local.get(id))[id];
  const tabs = stored ? [...stored.tabs] : [];
  const known = new Set(tabs.map(tab => tab.sourceTabId));
  for (const page of pages.sort((a,b) => a.index - b.index)) {
    const url = page.pendingUrl || page.url;
    if (!/^https?:\/\//i.test(url) || known.has(page.id)) continue;
    tabs.push({title:page.title || url, url, sourceTabId:page.id});
    known.add(page.id);
  }
  const name = setName.value.trim() || defaultName;
  if (!tabs.length) return;
  if (!stored || tabs.length !== stored.tabs.length || name !== stored.name) {
    await chrome.storage.local.set({[id]:{id,name,tabs,created:stored?.created ?? Date.now()}});
  }
  retry.hidden = true;
  result.textContent = "「" + name + "」に " + tabs.length + " 件のタブを保存しました。";
}
function refresh() {
  pending = pending.then(saveWindow).catch(error => {
    result.textContent = "保存できませんでした。" + error.message;
    retry.hidden = false;
  });
}
async function start() {
  receiverWindow = (await chrome.windows.getCurrent()).id;
  const previous = (await chrome.storage.local.get(id))[id];
  if (previous) setName.value = previous.name;
  chrome.tabs.onAttached.addListener((_,info) => {
    if (info.newWindowId === receiverWindow) refresh();
  });
  setName.onchange = refresh;
  retry.onclick = refresh;
  refresh();
}
start().catch(error => { result.textContent = "初期化できませんでした。" + error.message; });
