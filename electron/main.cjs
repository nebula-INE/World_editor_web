const { app, BrowserWindow, session, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

let mainWindow;

function openExternal(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      void shell.openExternal(parsed.href);
    }
  } catch {
    // Ignore malformed or unsupported external URLs.
  }
}

function createWindow() {
  const indexFile = path.join(__dirname, '..', 'dist', 'index.html');
  const appUrl = pathToFileURL(indexFile).href;

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 960,
    minHeight: 640,
    show: false,
    backgroundColor: '#121418',
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  // Open web links in the user's default browser, never in the privileged app window.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url === appUrl || url.startsWith(`${appUrl}#`)) return;
    event.preventDefault();
    openExternal(url);
  });

  mainWindow.once('ready-to-show', () => mainWindow?.show());
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  void mainWindow.loadFile(indexFile);
}

app.setName('Axral WorldCode');
if (process.platform === 'win32') {
  app.setAppUserModelId('com.axral.worldcode');
}

app.whenReady().then(() => {
  // Vite's Blob downloads are routed through Electron's native Save dialog.
  session.defaultSession.on('will-download', (_event, item) => {
    const filename = (item.getFilename() || 'download').replace(/[\\/]/g, '_');
    item.setSaveDialogOptions({
      title: 'ファイルを保存',
      buttonLabel: '保存',
      defaultPath: path.join(app.getPath('downloads'), filename),
    });
  });

  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
