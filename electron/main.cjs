const { app, BrowserWindow, session, shell, protocol, net } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

let mainWindow;

const APP_SCHEME = 'axral';
const APP_HOST = 'worldcode';
const APP_URL_PREFIX = `${APP_SCHEME}://${APP_HOST}/`;

// Keep automated desktop UI tests isolated from a developer's normal app profile.
if (process.env.AXRAL_TEST_USER_DATA_DIR) {
  app.setPath('userData', path.resolve(process.env.AXRAL_TEST_USER_DATA_DIR));
}

// A stable standard/secure origin keeps localStorage persistent even when an
// AppImage is mounted from a different temporary path on each launch.
protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);

function registerAppProtocol() {
  const distDir = path.join(__dirname, '..', 'dist');

  protocol.handle(APP_SCHEME, (request) => {
    const requestUrl = new URL(request.url);
    if (requestUrl.host !== APP_HOST) {
      return new Response('Not found', { status: 404 });
    }

    const pathname = decodeURIComponent(requestUrl.pathname);
    const requestedPath = path.resolve(distDir, `.${pathname}`);
    const relativePath = path.relative(distDir, requestedPath);
    const isInsideDist = relativePath.length > 0 &&
      relativePath !== '..' &&
      !relativePath.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relativePath);

    if (!isInsideDist) {
      return new Response('Not found', { status: 404 });
    }

    return net.fetch(pathToFileURL(requestedPath).toString());
  });
}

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
    if (url.startsWith(APP_URL_PREFIX)) return;
    event.preventDefault();
    openExternal(url);
  });

  mainWindow.once('ready-to-show', () => mainWindow?.show());
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  void mainWindow.loadURL(`${APP_URL_PREFIX}index.html`);
}

app.setName('Axral WorldCode');
if (process.platform === 'win32') {
  app.setAppUserModelId('com.axral.worldcode');
}

app.whenReady().then(() => {
  registerAppProtocol();

  // Vite's Blob downloads are routed through Electron's native Save dialog.
  session.defaultSession.on('will-download', (_event, item) => {
    const filename = (item.getFilename() || 'download').replace(/[\\/]/g, '_');
    const testDownloadPath = process.env.AXRAL_TEST_DOWNLOAD_PATH;
    if (testDownloadPath) {
      item.setSavePath(path.resolve(testDownloadPath));
      return;
    }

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
