/**
 * Electron main process entry point.
 *
 * Secure defaults: contextIsolation on, nodeIntegration off, sandbox on.
 * Loads the existing AI brdr web UI (Vite dev server in dev, built file in prod).
 */
import { app, BrowserWindow } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEV_URL = process.env['AIBRDR_DESKTOP_URL'] ?? 'http://127.0.0.1:5173';

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#07111f',
    title: 'AI brdr',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const isDev = !app.isPackaged;
  if (isDev) {
    void win.loadURL(DEV_URL);
  } else {
    const indexPath = path.resolve(__dirname, '../../../web/dist/index.html');
    void win.loadFile(indexPath);
  }
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
