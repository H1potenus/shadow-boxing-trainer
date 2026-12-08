// Shadow Boxing Trainer — Electron main process
const { app, BrowserWindow, ipcMain, powerSaveBlocker, protocol, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..', 'src');
const IS_DEV = process.argv.includes('--dev');
const CAPTURE_ARG = process.argv.find((a) => a.startsWith('--capture'));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
};

// app:// scheme: so ES modules and fetch() work safely from the file system.
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

let win = null;
let blockerId = null;

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');

function readSettings() {
  try {
    return JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
  } catch {
    return null;
  }
}

function writeSettings(obj) {
  try {
    fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
    fs.writeFileSync(settingsFile(), JSON.stringify(obj, null, 2), 'utf8');
    return true;
  } catch (err) {
    console.error('Could not write settings:', err);
    return false;
  }
}

function createWindow() {
  const saved = readSettings() || {};
  const iconPath = path.join(__dirname, '..', 'build', 'icon.png');
  win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 640,
    minHeight: 520,
    title: 'Shadow Boxing Trainer',
    backgroundColor: saved.theme === 'light' ? '#eef1f5' : '#0e1116',
    autoHideMenuBar: true,
    alwaysOnTop: !!saved.alwaysOnTop,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    show: !CAPTURE_ARG,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false, // keep the bell and timer running while the window is in the background
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  Menu.setApplicationMenu(null);

  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') {
      win.setFullScreen(!win.isFullScreen());
      event.preventDefault();
    } else if (input.key === 'F12' && IS_DEV) {
      win.webContents.toggleDevTools();
      event.preventDefault();
    }
  });

  win.loadURL('app://local/index.html');
  if (CAPTURE_ARG) runCapture(CAPTURE_ARG.split('=')[1] || 'screenshots');
}

// Screenshot mode: `electron . --capture=folder` — saves the animation's key poses as PNGs.
function runCapture(dir) {
  const outDir = path.resolve(process.cwd(), dir);
  fs.mkdirSync(outDir, { recursive: true });
  win.setContentSize(1400, 860);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  win.webContents.once('did-finish-load', async () => {
    try {
      await wait(800);
      const scenes = await win.webContents.executeJavaScript('window.__debug.sceneList()');
      for (const scene of scenes) {
        win.setContentSize(scene.width || 1400, scene.height || 860);
        await wait(150);
        await win.webContents.executeJavaScript(`window.__debug.scene(${JSON.stringify(scene)})`);
        await wait(400);
        const img = await win.webContents.capturePage();
        fs.writeFileSync(path.join(outDir, `${scene.name}.png`), img.toPNG());
      }
      const voices = await win.webContents.executeJavaScript(
        "speechSynthesis.getVoices().map(v => `${v.name} | ${v.lang} | ${v.localService ? 'local' : 'network'}`)",
      );
      fs.writeFileSync(path.join(outDir, 'voices.txt'), voices.join('\n'), 'utf8');
      console.log(`CAPTURE_OK ${scenes.length} ${outDir}`);
    } catch (err) {
      console.error('CAPTURE_FAIL', err);
      process.exitCode = 1;
    }
    app.quit();
  });
}

app.whenReady().then(() => {
  protocol.handle('app', async (request) => {
    const url = new URL(request.url);
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/' || rel === '') rel = '/index.html';
    const full = path.normalize(path.join(ROOT, rel));
    if (!full.startsWith(ROOT)) return new Response('forbidden', { status: 403 });
    try {
      const data = await fs.promises.readFile(full);
      const type = MIME[path.extname(full).toLowerCase()] || 'application/octet-stream';
      return new Response(data, { headers: { 'content-type': type } });
    } catch {
      return new Response('not found', { status: 404 });
    }
  });

  ipcMain.handle('settings:load', () => readSettings());
  ipcMain.handle('settings:save', (_e, obj) => writeSettings(obj));
  ipcMain.handle('win:alwaysOnTop', (_e, on) => {
    win?.setAlwaysOnTop(!!on);
    return win?.isAlwaysOnTop();
  });
  ipcMain.handle('win:fullscreen', () => {
    if (win) win.setFullScreen(!win.isFullScreen());
    return win?.isFullScreen();
  });
  ipcMain.handle('power:keepAwake', (_e, on) => {
    if (on && blockerId === null) {
      blockerId = powerSaveBlocker.start('prevent-display-sleep');
    } else if (!on && blockerId !== null) {
      powerSaveBlocker.stop(blockerId);
      blockerId = null;
    }
    return blockerId !== null;
  });

  createWindow();
});

app.on('window-all-closed', () => app.quit());
