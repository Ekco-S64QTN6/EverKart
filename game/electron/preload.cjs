const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('everkart', {
  quit: () => ipcRenderer.send('quit'),
  setFullscreen: (on) => ipcRenderer.send('fullscreen', !!on),     // the options screen
  log: (line) => ipcRenderer.send('log', String(line).slice(0, 4000)),   // a line in this session's log file
  desktop: true,
  // races on the local network (lan.cjs): the host's door, and a guest at one
  lan: {
    open: () => ipcRenderer.invoke('lan:open'),                         // -> this machine's addresses
    close: () => ipcRenderer.invoke('lan:close'),
    knock: (address, code) => ipcRenderer.invoke('lan:knock', String(address), String(code)),   // -> the host's reply, or null
    onKnock: (answer) => ipcRenderer.on('lan:knock', async (e, id, code) => ipcRenderer.send('lan:answer', id, await answer(code))),
  },
});
