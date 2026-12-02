const $ = id => document.getElementById(id);
const selected = new Set();
let groups = [];
let opening = false;
function notice(message) { $("status").textContent = message; }
function element(tag, text) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  return node;
}
function checkbox(checked, change) {
  const input = element("input");
  input.type = "checkbox";
  input.checked = checked;
  input.onchange = () => change(input.checked);
  return input;
}
function row(tab, checked, change) {
  const label = element("label");
  label.className = "row";
  const title = element("span", tab.title || tab.url);
  title.append(element("small", tab.url));
  label.append(checkbox(checked, change), title);
  return label;
}
function updateOpen() {
  $("open").disabled = opening || !selected.size;
  $("open").textContent = selected.size ? selected.size + " 件のタブを開く" : "選択したタブを開く";
}
function render() {
  const shelf = $("shelf");
  shelf.replaceChildren();
  $("count").textContent = groups.length + " セット";
  if (!groups.length) {
    const empty = element("div");
    empty.className = "empty";
    empty.append(element("b", "棚はまだ空です"), "上の「このウィンドウを保存」から最初のセットを追加できます。");
    shelf.append(empty);
  }
  for (const group of groups) {
    const article = element("article");
    const head = element("div");
    head.className = "grouphead";
    const label = element("label");
    const keys = group.tabs.map((_, i) => group.id + "/" + i);
    const all = checkbox(false, checked => {
      keys.forEach(key => checked ? selected.add(key) : selected.delete(key));
      render();
    });
    function sync() {
      const count = keys.filter(key => selected.has(key)).length;
      all.checked = count === keys.length;
      all.indeterminate = count > 0 && count < keys.length;
      updateOpen();
    }
    label.append(all, " " + group.name);
    const remove = element("button", "削除");
    remove.onclick = async () => {
      if (!confirm("「" + group.name + "」を棚から削除しますか？")) return;
      try { await chrome.storage.local.remove(group.id); }
      catch (error) { notice("削除できませんでした。" + error.message); }
    };
    head.append(label, remove);
    article.append(head, element("small", keys.length + " タブ　·　" + new Date(group.created).toLocaleString("ja-JP")));
    group.tabs.forEach((tab, i) => article.append(row(tab, selected.has(keys[i]), checked => {
      if (checked) selected.add(keys[i]); else selected.delete(keys[i]);
      sync();
    })));
    sync();
    shelf.append(article);
  }
  updateOpen();
}
async function load() {
  const items = await chrome.storage.local.get(null);
  groups = Object.entries(items).filter(([key]) => key.startsWith("set-")).map(([,group]) => group).sort((a,b) => b.created - a.created);
  const valid = new Set(groups.flatMap(g => g.tabs.map((_,i) => g.id + "/" + i)));
  for (const key of selected) if (!valid.has(key)) selected.delete(key);
  render();
}
let candidates = [];
let anchor = null;
let dragging = false;
let saving = false;
const drop = element("div", "選んだタブをここにドロップして保存");
drop.className = "drop";
$("choices").after(drop);
const hint = element("p", "行をクリックし、Shift＋クリックで範囲を選択。チェック欄で個別に追加できます。");
$("choices").before(hint);
$("receiver").onclick = async () => {
  try {
    await chrome.windows.create({type:"normal", width:650, height:460,
      url:chrome.runtime.getURL("receiver.html") + "#" + crypto.randomUUID()});
  } catch (error) { notice("保存用ウィンドウを開けませんでした。" + error.message); }
};
function candidateRow(tab, index) {
  const label = row(tab, true, syncChoices);
  const input = label.querySelector("input");
  label.draggable = true;
  label.onclick = event => {
    const inputs = choices();
    if (event.shiftKey && anchor !== null) {
      event.preventDefault();
      const start = Math.min(anchor,index), end = Math.max(anchor,index);
      // A cancelled native checkbox click restores its previous value.
      queueMicrotask(() => {
        inputs.forEach((item,i) => { item.checked = i >= start && i <= end; });
        syncChoices();
      });
      return;
    }
    anchor = index;
    if (event.target === input) return;
    event.preventDefault();
    inputs.forEach(item => { item.checked = item === input; });
    syncChoices();
  };
  label.ondragstart = event => {
    if (!input.checked) {
      choices().forEach(item => { item.checked = item === input; });
      anchor = index;
    }
    syncChoices();
    dragging = true;
    event.dataTransfer.setData("text/plain", String(index));
    event.dataTransfer.effectAllowed = "copy";
    drop.classList.add("ready");
  };
  label.ondragend = clearDrag;
  return label;
}
function clearDrag() {
  dragging = false;
  drop.classList.remove("ready");
}
drop.ondragover = event => {
  if (dragging) { event.preventDefault(); event.dataTransfer.dropEffect = "copy"; }
};
drop.ondrop = event => {
  if (!dragging) return;
  event.preventDefault(); clearDrag();
  $("form").requestSubmit();
};
function choices() { return [...$("choices").querySelectorAll("input")]; }
function syncChoices() {
  const inputs = choices();
  $("toggle").textContent = inputs.every(input => input.checked) ? "すべて解除" : "すべて選択";
  $("save").disabled = saving || !inputs.some(input => input.checked);
}
$("capture").onclick = async () => {
  try {
    const tabs = await chrome.tabs.query({currentWindow:true});
    candidates = tabs.sort((a,b) => a.index - b.index).map(t => ({title:t.title, url:t.pendingUrl || t.url})).filter(t => /^https?:\/\//i.test(t.url));
    if (!candidates.length) return notice("このウィンドウには保存できるWebページがありません。ページを開いてからお試しください。");
    $("name").value = new Date().toLocaleDateString("ja-JP") + " のタブ";
    anchor = null;
    $("choices").replaceChildren(...candidates.map(candidateRow));
    syncChoices();
    $("modal").showModal();
    $("name").select();
  } catch (e) { notice("タブの取得に失敗しました。" + e.message); }
};
$("toggle").onclick = () => {
  anchor = null;
  const inputs = choices(), checked = !inputs.every(input => input.checked);
  inputs.forEach(input => input.checked = checked);
  syncChoices();
};
$("cancel").onclick = () => $("modal").close();
$("form").onsubmit = async event => {
  event.preventDefault();
  const name = $("name").value.trim(), tabs = candidates.filter((_,i) => choices()[i].checked);
  if (!name) { $("name").focus(); return; }
  if (!tabs.length || $("save").disabled) return;
  saving = true;
  $("save").disabled = true;
  const id = "set-" + crypto.randomUUID();
  try {
    await chrome.storage.local.set({[id]:{id,name,tabs,created:Date.now()}});
    $("modal").close(); notice("「" + name + "」を保存しました。");
  } catch(e) { alert("保存できませんでした。" + e.message); }
  finally { saving = false; syncChoices(); }
};
$("open").onclick = async () => {
  if (opening) return;
  opening = true; updateOpen();
  const queue = groups.flatMap(g => g.tabs.map((tab,i) => ({tab,key:g.id + "/" + i}))).filter(item => selected.has(item.key));
  let done = 0;
  try {
    const windowId = (await chrome.windows.getCurrent()).id;
    for (const {tab,key} of queue) {
      try {
        await chrome.tabs.create({windowId,url:tab.url,active:false});
        selected.delete(key); done++;
      } catch { /* Keep failed entries selected for retry. */ }
    }
    notice(done + " 件のタブを開きました。" + (queue.length > done ? " 開けなかった " + (queue.length-done) + " 件を再選択しています。" : ""));
  } catch(e) { notice("ウィンドウを取得できませんでした。" + e.message); }
  finally { opening = false; render(); }
};
if (globalThis.chrome?.storage?.local && chrome.tabs) {
  chrome.storage.onChanged.addListener((_,area) => { if (area === "local") load().catch(e => notice(e.message)); });
  load().catch(e => notice(e.message));
} else {
  render(); $("capture").disabled = true; $("receiver").disabled = true;
  notice("フォルダーをChromeまたはEdgeの拡張機能として読み込み、ツールバーから開いてください。");
}
