// A native window close can otherwise tear down the renderer between the
// final keystroke and IndexedDB's transaction-complete event.
const { ipcMain, dialog } = require("electron");
function guardWorkspace(win, installing) {
  const wc = win.webContents;
  let ready = false,
    permitted = false,
    next = 0,
    pending,
    timer;
  function valid(e) {
    return (
      !wc.isDestroyed() && e.sender === wc && e.senderFrame === wc.mainFrame
    );
  }
  function register(event) {
    if (valid(event)) ready = true;
  }
  function finish() {
    clearTimeout(timer);
    pending = null;
  }
  async function failure(id) {
    if (pending !== id || wc.isDestroyed()) return;
    clearTimeout(timer);
    pending = -id;
    let choice;
    try {
      choice = await dialog.showMessageBox(win, {
        type: "warning",
        title: "Nexus OS",
        message: "未能确认最近的修改已保存",
        detail:
          "可以返回工作区检查磁盘空间并导出备份，或重试保存。直接退出可能丢失最近的修改。",
        buttons: ["返回工作区", "重试保存", "仍然退出"],
        cancelId: 0,
        defaultId: 0,
        noLink: true,
      });
    } catch {}
    if (wc.isDestroyed() || pending !== -id) return;
    finish();
    if (choice?.response === 2) permitted = true;
    if (choice?.response === 1 || permitted) win.close();
    else wc.send("workspace-resume");
  }
  function reply(event, id, ok) {
    if (!valid(event) || id !== pending || id <= 0) return;
    if (ok !== true) return void failure(id);
    finish();
    permitted = true;
    win.close();
  }
  function reset() {
    ready = false;
    permitted = false;
    finish();
  }
  ipcMain.on("workspace-ready", register);
  ipcMain.on("workspace-saved", reply);
  wc.on("did-start-navigation", (_e, _url, inPlace, mainFrame) => {
    if (mainFrame && !inPlace) reset();
  });
  wc.on("render-process-gone", reset);
  win.on("close", (event) => {
    if (
      !ready ||
      permitted ||
      wc.isDestroyed() ||
      wc.isCrashed() ||
      installing()
    )
      return;
    event.preventDefault();
    if (pending) return;
    const id = (pending = ++next);
    timer = setTimeout(() => void failure(id), 12000);
    wc.send("workspace-close", id);
  });
  win.once("closed", () => {
    finish();
    ipcMain.removeListener("workspace-ready", register);
    ipcMain.removeListener("workspace-saved", reply);
  });
}
module.exports = { guardWorkspace };
