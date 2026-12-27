import { contextBridge, ipcRenderer } from 'electron';

const api = {
  request: (
    method: string,
    path: string,
    body?: unknown,
  ): Promise<{ status: number; json: unknown }> =>
    ipcRenderer.invoke('api:request', method, path, body),
};

contextBridge.exposeInMainWorld('astro', {
  api,
  appInfo: (): Promise<{ version: string; electron: string; platform: string }> =>
    ipcRenderer.invoke('app:info'),
  backend: (): Promise<{ running: boolean; pid: number | null; error: string | null }> =>
    ipcRenderer.invoke('backend:status'),
  pickFolder: (): Promise<string | null> => ipcRenderer.invoke('dialog:folder'),
});
