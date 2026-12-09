import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { API_METHODS, EVENT_CHANNEL, channel, type AppEvent, type HyperxApi } from '../shared/ipc.js';

const calls = Object.fromEntries(API_METHODS.map((m) => [m, (...args: unknown[]) => ipcRenderer.invoke(channel(m), ...args)]));

const api = {
  ...calls,
  onEvent(cb: (e: AppEvent) => void) {
    const listener = (_e: IpcRendererEvent, ev: AppEvent) => cb(ev);
    ipcRenderer.on(EVENT_CHANNEL, listener);
    return () => void ipcRenderer.removeListener(EVENT_CHANNEL, listener);
  },
} as HyperxApi;

contextBridge.exposeInMainWorld('hyperx', api);
