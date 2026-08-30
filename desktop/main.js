/**
 * Electron main process — the Admin desktop app.
 *
 * Self-contained: on launch it starts the bundled SmartGenX backend
 * (backend/server.js, Supabase/Postgres-backed) as a child process on this
 * machine, waits for it to come up, then loads the app from it. The admin's
 * PC needs internet (the data lives in Supabase), but no separate server
 * install or deployment is required.
 *
 * Teachers on the same WiFi can point the mobile app at this PC
 * (File → Teacher Connection Info shows the address).
 *
 * If a hosted server exists later, File → Change Server… switches this app
 * into a thin client for that URL (stored in userData/config.json) and the
 * embedded backend is no longer started.
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');
const { spawn } = require('child_process');
const { app, BrowserWindow, Menu, ipcMain, shell, dialog } = require('electron');

// Some Windows machines (VMs, remote desktops, older/virtual GPUs) fail to
// initialize Chromium's GPU process silently, leaving the window blank.
// Software rendering is slightly slower but always works — this app is a
// data-entry tool, not a graphics app, so the tradeoff is a non-issue.
app.disableHardwareAcceleration();

const SERVER_PORT = 5000;
const LOCAL_SERVER_URL = `http://localhost:${SERVER_PORT}`;
// Production default: the shipped app is a THIN CLIENT of the hosted SmartGenX
// cloud (React frontend on Render → Express API on Render → Supabase/Postgres).
// No embedded server, no local database, no LAN/Wi-Fi dependency, no secrets in
// the package. A school can still point at a self-hosted server via
// File → Change Server…, which writes config.json and takes precedence.
const CLOUD_APP_URL = (process.env.SGX_CLOUD_URL || 'https://smartgenx-web.onrender.com').replace(/\/+$/, '');
const CONFIG_PATH = path.join(app.getPath('userData'), 'config.json');
const SERVER_LOG_PATH = path.join(app.getPath('userData'), 'server.log');

function readConfig() {
  try { return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')); } catch { return {}; }
}
function writeConfig(cfg) {
  fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2));
}

function normalizeUrl(raw) {
  let url = (raw || '').trim();
  if (!url) return '';
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  return url.replace(/\/+$/, '');
}

// ── Embedded backend ──────────────────────────────────────────────────────────

let serverProc = null;

function probeHealth(baseUrl) {
  return new Promise((resolve) => {
    const req = http.get(`${baseUrl}/api/health`, { timeout: 2000 }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('timeout', () => { req.destroy(); resolve(false); });
    req.on('error', () => resolve(false));
  });
}

function startEmbeddedServer() {
  // Run the OFFLINE (SQLite) backend. It is fully self-contained — no internet
  // and no external database required — which is what makes the packaged app
  // start reliably on any Windows PC. It still syncs up to a central Postgres
  // server later (when CENTRAL_URL is configured) without any code change.
  const serverPath = path.join(__dirname, '..', 'backend', 'server.local.js');

  // Everything the backend writes must live under the user profile, because the
  // installed backend/ directory is read-only (Program Files / asar resources).
  const dataDir = path.join(app.getPath('userData'), 'data');
  fs.mkdirSync(dataDir, { recursive: true });

  const logFd = fs.openSync(SERVER_LOG_PATH, 'a');
  fs.writeSync(logFd, `\n──── SmartGenX server starting ${new Date().toISOString()} ────\n`);

  serverProc = spawn(process.execPath, [serverPath], {
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      SERVER_PORT: String(SERVER_PORT),
      SGX_LAN_DISCOVERY: '1', // advertise on WiFi so teacher phones auto-find this PC
      // backend/ is read-only once installed — all writable data goes to AppData
      SQLITE_PATH: path.join(dataDir, 'admin.db'),
      SGX_BACKUP_DIR: path.join(dataDir, 'backups'),
      SGX_UPLOAD_DIR: path.join(app.getPath('userData'), 'uploads'),
      SGX_SECURE_UPLOAD_DIR: path.join(app.getPath('userData'), 'secure-uploads'),
    },
    stdio: ['ignore', logFd, logFd],
    windowsHide: true,
  });
  serverProc.on('exit', () => { serverProc = null; });
}

/**
 * Make sure a backend is reachable on localhost:5000. Reuses one that is
 * already running (dev server, or a second app instance); otherwise starts
 * the bundled backend and waits for it. The startup wait is generous because
 * the server retries transient Supabase DNS/network failures before listening.
 */
async function ensureLocalServer() {
  if (await probeHealth(LOCAL_SERVER_URL)) return true;
  if (!serverProc) startEmbeddedServer();
  const deadline = Date.now() + 90000;
  while (Date.now() < deadline) {
    await new Promise(r => setTimeout(r, 1000));
    if (await probeHealth(LOCAL_SERVER_URL)) return true;
    if (!serverProc) return false; // crashed — details are in server.log
  }
  return false;
}

// ── Window & navigation ───────────────────────────────────────────────────────

let mainWindow = null;

function loadSetupScreen() {
  mainWindow.loadFile(path.join(__dirname, 'setup.html'));
}

async function loadApp() {
  // Destination priority:
  //   1. config.serverUrl — an explicit self-hosted server (File → Change Server…)
  //   2. CLOUD_APP_URL    — the hosted SmartGenX cloud (production default)
  const { serverUrl } = readConfig();
  const target = serverUrl || CLOUD_APP_URL;

  mainWindow.loadFile(path.join(__dirname, 'loading.html'));
  // Give a brief splash, then load the live app. loadURL resolves once the page
  // starts; a cold-started free instance can take ~30–50s on first open, which
  // loadURL waits through. Only a hard failure (offline / DNS) falls back to the
  // setup screen so the user can retry or enter a different server.
  try {
    await mainWindow.loadURL(target);
  } catch {
    if (!mainWindow) return;
    dialog.showMessageBox(mainWindow, {
      type: 'error',
      title: 'Could not reach SmartGenX',
      message: 'SmartGenX could not connect to the server.',
      detail: `Tried: ${target}\n\nMost common cause: no internet connection.\nYou can retry, or set a different server address.`,
      buttons: ['Retry', 'Change Server…', 'Quit'],
    }).then(({ response }) => {
      if (response === 0) loadApp();
      else if (response === 1) loadSetupScreen();
      else app.quit();
    });
  }
}

ipcMain.handle('set-server-url', (_evt, raw) => {
  const url = normalizeUrl(raw);
  if (!url) throw new Error('Enter a server address');
  writeConfig({ serverUrl: url });
  loadApp();
  return url;
});

ipcMain.handle('get-server-url', () => readConfig().serverUrl || '');

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: 'SmartGenX — School Management',
    backgroundColor: '#0f172a',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, // renderer cannot touch Node
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Open external links in the system browser, never in-app.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) { shell.openExternal(url); return { action: 'deny' }; }
    return { action: 'allow' };
  });

  mainWindow.on('closed', () => { mainWindow = null; });
  loadApp();
}

function lanAddresses() {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter(i => i && i.family === 'IPv4' && !i.internal)
    .map(i => i.address);
}

function showTeacherInfo() {
  const ips = lanAddresses();
  dialog.showMessageBox(mainWindow, {
    type: 'info',
    title: 'Teacher Connection Info',
    message: 'Connect the Teacher mobile app to this computer',
    detail: ips.length
      ? `On the teacher's phone (same WiFi as this computer), open the SmartGenX app and enter the server address:\n\n${ips.map(ip => `http://${ip}:${SERVER_PORT}`).join('\n')}\n\nKeep this app open while teachers are working.`
      : 'No network connection found. Connect this computer to the school WiFi first.',
  });
}

const menu = Menu.buildFromTemplate([
  {
    label: 'File',
    submenu: [
      { label: 'Teacher Connection Info', click: () => showTeacherInfo() },
      { label: 'Change Server…', click: () => loadSetupScreen() },
      { label: 'Reload', accelerator: 'CmdOrCtrl+R', click: () => loadApp() },
      { type: 'separator' },
      { role: 'quit' },
    ],
  },
  { role: 'editMenu' },
  { role: 'viewMenu' },
]);
Menu.setApplicationMenu(menu);

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('quit', () => { if (serverProc) serverProc.kill(); });
