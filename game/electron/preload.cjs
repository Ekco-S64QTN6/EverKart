const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('everkart', {
  quit: () => ipcRenderer.send('quit'),
  setFullscreen: (on) => ipcRenderer.send('fullscreen', !!on),     // the options screen
  log: (line) => ipcRenderer.send('log', String(line).slice(0, 4000)),   // a line in this session's log file
  desktop: true,
  // a new version on GitHub (update.cjs): check() -> { version, notes, page, install } or null;
  // get(progress) downloads its Setup and runs it (the game closes); page() shows where it is
  update: {
    check: () => ipcRenderer.invoke('update:check'),
    get: (progress) => { ipcRenderer.removeAllListeners('update:progress'); ipcRenderer.on('update:progress', (e, f) => progress(f)); return ipcRenderer.invoke('update:get'); },
    page: () => ipcRenderer.send('update:page'),
  },
  // races on the local network (lan.cjs): the host's door, and a guest at one
  lan: {
    open: () => ipcRenderer.invoke('lan:open'),                         // -> this machine's addresses
    close: () => ipcRenderer.invoke('lan:close'),
    knock: (address, code) => ipcRenderer.invoke('lan:knock', String(address), String(code)),   // -> the host's reply, or null
    onKnock: (answer) => ipcRenderer.on('lan:knock', async (e, id, code) => ipcRenderer.send('lan:answer', id, await answer(code))),
  },
});
