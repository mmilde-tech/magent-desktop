const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("magentDesktop", {
  pickWorkspace: () => ipcRenderer.invoke("pick-workspace"),
  pickImage: () => ipcRenderer.invoke("pick-image"),
  ensureBridge: () => ipcRenderer.invoke("ensure-bridge"),
  getBridgeUrl: () => ipcRenderer.invoke("get-bridge-url"),
  getBridgeHttp: () => ipcRenderer.invoke("get-bridge-http"),
  getBridgeToken: () => ipcRenderer.invoke("get-bridge-token"),
  openExternal: (url) => ipcRenderer.invoke("open-external", url),
  openFolder: (folder) => ipcRenderer.invoke("open-folder", folder),
  defaultWorkspace: () => ipcRenderer.invoke("default-workspace"),
  getSetupStatus: () => ipcRenderer.invoke("get-setup-status"),
});