const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("onNexusUpdate", (cb) => {
  const handle = (_, state) => cb(state);
  ipcRenderer.on("update-state", handle);
  return () => ipcRenderer.off("update-state", handle);
});
contextBridge.exposeInMainWorld("onModelData", (id, onData) => {
  const handle = (_, requestId, chunk, index) => {
    if (id === requestId) onData(chunk, index);
  };
  ipcRenderer.on("model-data", handle);
  return () => ipcRenderer.off("model-data", handle);
});
for (const [name, channel] of [
  ["onLessonFind", "lesson-find"],
  ["onLessonCapture", "lesson-capture"],
  ["onLessonMode", "lesson-mode"],
  ["onScreenCommand", "screen-command"],
  ["onPythonExit", "python-exit"],
]) {
  contextBridge.exposeInMainWorld(name, (show) => {
    const handle = (_, id, mode) => show(id, mode);
    ipcRenderer.on(channel, handle);
    return () => ipcRenderer.off(channel, handle);
  });
}
contextBridge.exposeInMainWorld("desktop", (action, data) =>
  ipcRenderer.invoke("desktop", action, data),
);

contextBridge.exposeInMainWorld("onWorkspaceClose", (flush, resume) => {
  ipcRenderer.on("workspace-close", async (_, id) => {
    let saved = false;
    try {
      saved = (await flush()) === true;
    } catch {}
    ipcRenderer.send("workspace-saved", id, saved);
  });
  ipcRenderer.on("workspace-resume", () => resume());
  ipcRenderer.send("workspace-ready");
});
