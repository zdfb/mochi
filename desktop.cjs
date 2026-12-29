const { app, BrowserWindow, dialog, ipcMain } = require("electron");
const path = require("node:path");
let backend, win;
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => win?.focus());
  app
    .whenReady()
    .then(async () => {
      const { start } = await import("./server/index.mjs");
      backend = await start(0, process.env.MOCHI_HOME);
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
      await win.loadURL(backend.url);
    })
    .catch((e) => {
      dialog.showErrorBox("Mochi", e.message);
      app.quit();
    });
  app.on("window-all-closed", () => app.quit());
  app.on("before-quit", () => backend?.stop());
}
