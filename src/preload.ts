import { contextBridge, ipcRenderer } from 'electron';
contextBridge.exposeInMainWorld('app', { call: (name: string, args: unknown[]) => ipcRenderer.invoke('call', name, args), onChange: (fn: () => void) => { ipcRenderer.on('changed', () => fn()); } });
