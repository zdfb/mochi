const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("mochi", {
  pick: () => ipcRenderer.invoke("directory"),
});
