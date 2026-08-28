/**
 * Preload — the ONLY bridge between the sandboxed renderer and Node.
 * contextIsolation is on, so we expose a tiny, explicit API surface via
 * contextBridge. Never expose `require`, `ipcRenderer` raw, or fs to the page.
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('smartgenx', {
  platform: 'electron',
  version: process.env.npm_package_version || '1.0.0',
  // Used only by setup.html (the local "connect to server" screen) — the
  // hosted web app itself needs nothing else from Node.
  setServerUrl: (url) => ipcRenderer.invoke('set-server-url', url),
  getServerUrl: () => ipcRenderer.invoke('get-server-url'),
});
