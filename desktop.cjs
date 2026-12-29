const { app, BrowserWindow, dialog, ipcMain } = require("electron");
const path = require("node:path");
let win;
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => win?.focus());
  app
    .whenReady()
    .then(async () => {
      const { connect } = await import("./server/daemon.mjs");
      const backend = await connect();
      win = new BrowserWindow({
        width: 1360,
        height: 880,
        minWidth: 720,
        minHeight: 580,
        title: "Mochi",
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          preload: path.join(__dirname, "preload.cjs"),
        },
      });
      ipcMain.handle(
        "directory",
        async () =>
          (await dialog.showOpenDialog(win, { properties: ["openDirectory"] }))
            .filePaths[0],
      );
      win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      win.webContents.on("will-navigate", (e) => e.preventDefault());
      await win.loadURL(backend.url + "/#session=" + backend.token);
    })
    .catch((e) => {
      dialog.showErrorBox("Mochi", e.message);
      app.quit();
    });
  app.on("window-all-closed", () => app.quit());
}
