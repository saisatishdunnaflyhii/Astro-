import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { BrowserWindow, app, dialog, ipcMain } from 'electron';
import { ensureBackend, type BackendInfo } from './backend';

const dataDir = process.env['ASTRO_DATA_DIR'] ?? join(app.getPath('appData'), 'Astro');
mkdirSync(dataDir, { recursive: true });
app.setPath('userData', dataDir);

let backend: BackendInfo | null = null;
let backendError: string | null = null;

const backendScript = () =>
  app.isPackaged
    ? join(process.resourcesPath, 'backend', 'main.js')
    : join(app.getAppPath(), '..', 'backend', 'dist', 'main.js');

function registerIpc(): void {
  ipcMain.handle('api:request', async (_event, method: string, path: string, body?: unknown) => {
    if (!backend)
      return { status: 503, json: { error: backendError ?? 'the backend is not running' } };
    const res = await fetch(`http://127.0.0.1:${backend.port}${path}`, {
      method,
      headers: { authorization: `Bearer ${backend.token}`, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, json: await res.json().catch(() => null) };
  });
  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    electron: process.versions.electron,
    platform: process.platform,
  }));
  ipcMain.handle('backend:status', () => ({
    running: backend !== null,
    pid: backend?.pid ?? null,
    error: backendError,
  }));
  ipcMain.handle('dialog:folder', async () => {
    const fake = process.env['ASTRO_TEST_PICK_FOLDER'];
    if (fake) return fake;
    const result = await dialog.showOpenDialog({
      properties: ['openDirectory', 'createDirectory'],
    });
    return result.canceled ? null : (result.filePaths[0] ?? null);
  });
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1000,
    minHeight: 640,
    backgroundColor: '#1a1a1a',
    title: 'Astro',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  if (process.env['ELECTRON_RENDERER_URL']) void win.loadURL(process.env['ELECTRON_RENDERER_URL']);
  else void win.loadFile(join(__dirname, '../renderer/index.html'));
}

app.whenReady().then(async () => {
  registerIpc();
  try {
    backend = await ensureBackend(dataDir, backendScript());
  } catch (error) {
    backendError = error instanceof Error ? error.message : String(error);
  }
  createWindow();
});
app.on('window-all-closed', () => app.quit());
