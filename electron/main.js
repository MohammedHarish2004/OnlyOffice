const { app, BrowserWindow, ipcMain, Tray, Menu, shell, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');
const { spawn, execFile } = require('child_process');

// Single-instance lock: prevent duplicate Electron control panels
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

const ROOT_DIR = app.isPackaged ? process.resourcesPath : path.resolve(__dirname, '..');
const SERVER_DIR = app.isPackaged ? path.join(ROOT_DIR, 'app-server') : path.join(ROOT_DIR, 'server');
const STORAGE_DIR = path.join(ROOT_DIR, 'storage');
const DB_PATH = path.join(STORAGE_DIR, 'onedrive.db');
const DOCKER_COMPOSE_PATH = path.join(ROOT_DIR, 'docker-compose.yml');
const ICON_PATH = path.join(__dirname, 'assets', 'icon.png');
const DOCKER_DESKTOP_EXE = 'C:\\Program Files\\Docker\\Docker\\Docker Desktop.exe';

const PORT = 3000;
const ONLYOFFICE_PORT = 8080;
const ONLYOFFICE_CONTAINER = 'office-drive-onlyoffice';

let mainWindow = null;
let tray = null;
let isQuitting = false;
let backendProcess = null;
let intentionalStop = false;
let statusTimer = null;
const logBuffer = [];
const MAX_LOGS = 300;

function addLog(source, message) {
  const ts = new Date().toLocaleTimeString();
  const lines = String(message).split(/\r?\n/).filter((l) => l.trim().length > 0);
  for (const line of lines) {
    const entry = `[${ts}] [${source}] ${line}`;
    logBuffer.push(entry);
    if (logBuffer.length > MAX_LOGS) logBuffer.shift();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('log-line', entry);
    }
  }
}

function getLanIps() {
  const nets = os.networkInterfaces();
  const preferred = [];
  const fallback = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        if (net.address.startsWith('169.254.') || name.toLowerCase().includes('vethernet')) {
          fallback.push({ name, address: net.address });
        } else {
          preferred.push({ name, address: net.address });
        }
      }
    }
  }
  return preferred.length > 0 ? preferred : fallback;
}

function execPromise(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    execFile(cmd, args, { windowsHide: true, timeout: opts.timeout || 15000, cwd: opts.cwd || ROOT_DIR }, (err, stdout, stderr) => {
      resolve({
        ok: !err,
        code: err ? err.code : 0,
        stdout: (stdout || '').trim(),
        stderr: (stderr || '').trim(),
      });
    });
  });
}

function httpGetText(url, timeoutMs = 2500) {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, body: data.trim() }));
    });
    req.setTimeout(timeoutMs, () => {
      req.destroy();
      resolve({ ok: false, error: 'timeout' });
    });
    req.on('error', (err) => resolve({ ok: false, error: err.message }));
  });
}

async function checkBackendHealth() {
  const res = await httpGetText(`http://127.0.0.1:${PORT}/api/health`, 2000);
  if (res.ok) {
    return { running: true, healthy: true, managed: Boolean(backendProcess), error: null };
  }
  return {
    running: Boolean(backendProcess),
    healthy: false,
    managed: Boolean(backendProcess),
    error: backendProcess ? 'Backend starting or unhealthy' : 'Backend is stopped',
  };
}

function checkDatabaseStatus() {
  if (fs.existsSync(DB_PATH)) {
    const st = fs.statSync(DB_PATH);
    return { exists: true, sizeBytes: st.size, path: DB_PATH };
  }
  return { exists: false, sizeBytes: 0, path: DB_PATH };
}

async function checkDockerStatus() {
  const ver = await execPromise('docker', ['info', '--format', '{{.ServerVersion}}'], { timeout: 4000 });
  if (ver.ok && ver.stdout) {
    return { installed: true, running: true, version: ver.stdout, error: null };
  }
  const installed = fs.existsSync(DOCKER_DESKTOP_EXE);
  const procCheck = await execPromise('powershell', ['-NoProfile', '-Command', '(Get-Process "Docker Desktop" -ErrorAction SilentlyContinue | Measure-Object).Count'], { timeout: 3000 });
  const guiRunning = parseInt(procCheck.stdout || '0', 10) > 0;
  return {
    installed,
    running: false,
    guiRunning,
    version: null,
    error: guiRunning
      ? 'Docker Desktop is open, waiting for Linux Engine (open Docker Desktop if prompted).'
      : 'Docker Desktop is not running.',
  };
}

async function checkOnlyOfficeStatus(dockerStatus) {
  const health = await httpGetText(`http://127.0.0.1:${ONLYOFFICE_PORT}/healthcheck`, 2000);
  if (health.ok && health.body === 'true') {
    return { available: true, state: 'healthy', containerRunning: true, error: null };
  }

  if (!dockerStatus.running) {
    return { available: false, state: 'stopped', containerRunning: false, error: 'Docker Engine is not running' };
  }

  const inspect = await execPromise('docker', ['inspect', '-f', '{{.State.Running}}', ONLYOFFICE_CONTAINER], { timeout: 4000 });
  const containerRunning = inspect.ok && inspect.stdout === 'true';

  return {
    available: false,
    state: containerRunning ? 'starting' : 'stopped',
    containerRunning,
    error: containerRunning ? 'ONLYOFFICE container is starting up...' : 'ONLYOFFICE container is stopped',
  };
}

async function collectFullStatus() {
  const [backend, docker] = await Promise.all([checkBackendHealth(), checkDockerStatus()]);
  const onlyoffice = await checkOnlyOfficeStatus(docker);
  const database = checkDatabaseStatus();
  const lanIps = getLanIps();
  const primaryIp = lanIps[0]?.address || '127.0.0.1';

  let overall = 'stopped';
  if (backend.healthy && onlyoffice.available) overall = 'ready';
  else if (backend.healthy) overall = 'partial';
  else if (backend.running || docker.guiRunning || onlyoffice.containerRunning) overall = 'starting';

  return {
    overall,
    backend,
    database,
    docker,
    onlyoffice,
    lanIps,
    employeeUrl: `http://${primaryIp}:${PORT}`,
    localUrl: `http://localhost:${PORT}`,
    port: PORT,
    onlyofficePort: ONLYOFFICE_PORT,
  };
}

async function broadcastStatus() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    const status = await collectFullStatus();
    mainWindow.webContents.send('status-update', status);
  }
}

async function startBackend() {
  const existing = await checkBackendHealth();
  if (existing.healthy) {
    addLog('Backend', 'Express backend is already running on port ' + PORT);
    return { ok: true, alreadyRunning: true };
  }
  if (backendProcess) {
    addLog('Backend', 'Backend process is already starting...');
    return { ok: true, alreadyRunning: true };
  }

  intentionalStop = false;
  addLog('Backend', `Starting Express server in ${SERVER_DIR}...`);

  backendProcess = spawn('node', ['src/index.js'], {
    cwd: SERVER_DIR,
    windowsHide: true,
    env: { ...process.env, PORT: String(PORT), HOST: '0.0.0.0' },
  });

  backendProcess.stdout.on('data', (d) => addLog('Backend', d.toString()));
  backendProcess.stderr.on('data', (d) => addLog('Backend ERR', d.toString()));

  backendProcess.on('exit', (code) => {
    addLog('Backend', `Process exited with code ${code}`);
    backendProcess = null;
    broadcastStatus();
    if (!intentionalStop && !isQuitting) {
      addLog('Backend', 'Unexpected exit detected. Restarting in 3 seconds...');
      setTimeout(() => {
        if (!intentionalStop && !isQuitting) startBackend();
      }, 3000);
    }
  });

  // Wait up to 15s for health endpoint
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 500));
    const h = await checkBackendHealth();
    if (h.healthy) {
      addLog('Backend', 'Express backend is healthy.');
      await broadcastStatus();
      return { ok: true };
    }
  }
  await broadcastStatus();
  return { ok: false, error: 'Backend did not respond to /api/health within 15 seconds' };
}

async function stopBackend() {
  intentionalStop = true;
  if (backendProcess) {
    addLog('Backend', 'Stopping Express backend...');
    backendProcess.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 1000));
    if (backendProcess) {
      try { backendProcess.kill('SIGKILL'); } catch (_) {}
      backendProcess = null;
    }
  }
  await broadcastStatus();
  return { ok: true };
}

async function startOnlyOffice() {
  let docker = await checkDockerStatus();
  if (!docker.running) {
    if (!docker.installed) {
      const msg = 'Docker Desktop is not installed at C:\\Program Files\\Docker\\Docker\\Docker Desktop.exe';
      addLog('Docker', msg);
      return { ok: false, error: msg };
    }
    if (!docker.guiRunning) {
      addLog('Docker', 'Launching Docker Desktop...');
      spawn(DOCKER_DESKTOP_EXE, [], { detached: true, stdio: 'ignore' }).unref();
    } else {
      addLog('Docker', 'Docker Desktop is open; waiting for Linux Engine...');
    }

    // Wait up to 45s for Docker Engine
    for (let i = 0; i < 15; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      docker = await checkDockerStatus();
      if (docker.running) break;
    }
    if (!docker.running) {
      const msg = 'Docker Linux Engine did not become ready. Please open Docker Desktop and ensure WSL2 engine is running.';
      addLog('Docker', msg);
      await broadcastStatus();
      return { ok: false, error: msg };
    }
  }

  // Check if container is already running to avoid duplicate starts
  const oo = await checkOnlyOfficeStatus(docker);
  if (oo.available) {
    addLog('ONLYOFFICE', 'ONLYOFFICE container is already running and healthy.');
    return { ok: true, alreadyRunning: true };
  }

  if (!fs.existsSync(DOCKER_COMPOSE_PATH)) {
    const msg = `docker-compose.yml not found at ${DOCKER_COMPOSE_PATH}`;
    addLog('ONLYOFFICE', msg);
    return { ok: false, error: msg };
  }

  addLog('ONLYOFFICE', 'Starting ONLYOFFICE container via docker compose up -d (first run may take several minutes to download the image)...');
  const composeRes = await new Promise((resolve) => {
    const child = spawn('docker', ['compose', '-f', DOCKER_COMPOSE_PATH, 'up', '-d'], {
      cwd: ROOT_DIR,
      windowsHide: true,
    });
    let stderrBuf = '';
    child.stdout.on('data', (d) => addLog('ONLYOFFICE', d.toString()));
    child.stderr.on('data', (d) => {
      const txt = d.toString();
      stderrBuf += txt;
      addLog('ONLYOFFICE', txt);
    });
    child.on('error', (err) => resolve({ ok: false, stderr: err.message }));
    child.on('exit', (code) => resolve({ ok: code === 0, stderr: stderrBuf.trim() }));
  });
  if (!composeRes.ok) {
    const msg = composeRes.stderr || 'Failed to start ONLYOFFICE container';
    addLog('ONLYOFFICE ERR', msg);
    await broadcastStatus();
    return { ok: false, error: msg };
  }
  addLog('ONLYOFFICE', 'Container started, waiting for healthcheck...');

  // Poll healthcheck up to 90s
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    const h = await httpGetText(`http://127.0.0.1:${ONLYOFFICE_PORT}/healthcheck`, 2000);
    if (h.ok && h.body === 'true') {
      addLog('ONLYOFFICE', 'ONLYOFFICE healthcheck passed (true).');
      await broadcastStatus();
      return { ok: true };
    }
  }

  await broadcastStatus();
  return { ok: false, error: 'ONLYOFFICE container started, but healthcheck did not return true within 90s.' };
}

async function restartOnlyOffice() {
  addLog('ONLYOFFICE', 'Restarting ONLYOFFICE container...');
  const res = await execPromise('docker', ['compose', '-f', DOCKER_COMPOSE_PATH, 'restart'], { timeout: 60000 });
  if (!res.ok) {
    return startOnlyOffice();
  }
  await broadcastStatus();
  return { ok: true };
}

function createWindow() {
  const icon = fs.existsSync(ICON_PATH) ? nativeImage.createFromPath(ICON_PATH) : undefined;
  mainWindow = new BrowserWindow({
    width: 980,
    height: 740,
    minWidth: 780,
    minHeight: 600,
    title: 'Office Drive Server — Control Panel',
    icon,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  // Minimize to tray when user clicks X unless explicitly quitting
  mainWindow.on('close', (e) => {
    if (!isQuitting && tray) {
      e.preventDefault();
      mainWindow.hide();
    }
  });
}

function createTray() {
  const icon = fs.existsSync(ICON_PATH)
    ? nativeImage.createFromPath(ICON_PATH).resize({ width: 16, height: 16 })
    : nativeImage.createEmpty();
  tray = new Tray(icon);
  tray.setToolTip('Office Drive Server');
  const contextMenu = Menu.buildFromTemplate([
    { label: 'Show Control Panel', click: () => { mainWindow?.show(); mainWindow?.focus(); } },
    { label: 'Open Office Drive in Browser', click: () => shell.openExternal(`http://localhost:${PORT}`) },
    { type: 'separator' },
    { label: 'Restart Backend', click: async () => { await stopBackend(); await startBackend(); } },
    { label: 'Exit & Shutdown Server', click: () => shutdownAndQuit() },
  ]);
  tray.setContextMenu(contextMenu);
  tray.on('double-click', () => { mainWindow?.show(); mainWindow?.focus(); });
}

async function shutdownAndQuit() {
  isQuitting = true;
  if (statusTimer) clearInterval(statusTimer);
  await stopBackend();
  app.quit();
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
});

app.whenReady().then(async () => {
  createWindow();
  createTray();

  // IPC Handlers
  ipcMain.handle('get-status', () => collectFullStatus());
  ipcMain.handle('start-all', async () => {
    const bRes = await startBackend();
    const ooRes = await startOnlyOffice();
    return { backend: bRes, onlyoffice: ooRes };
  });
  ipcMain.handle('stop-backend', () => stopBackend());
  ipcMain.handle('restart-backend', async () => {
    await stopBackend();
    return startBackend();
  });
  ipcMain.handle('start-onlyoffice', () => startOnlyOffice());
  ipcMain.handle('restart-onlyoffice', () => restartOnlyOffice());
  ipcMain.handle('refresh-lan-ip', async () => {
    await broadcastStatus();
    return getLanIps();
  });
  ipcMain.handle('open-local-app', () => shell.openExternal(`http://localhost:${PORT}`));
  ipcMain.handle('open-storage-folder', () => {
    if (!fs.existsSync(STORAGE_DIR)) fs.mkdirSync(STORAGE_DIR, { recursive: true });
    return shell.openPath(STORAGE_DIR);
  });
  ipcMain.handle('get-logs', () => logBuffer);
  ipcMain.handle('clear-logs', () => { logBuffer.length = 0; return []; });
  ipcMain.handle('get-auto-start', () => app.getLoginItemSettings().openAtLogin);
  ipcMain.handle('set-auto-start', (_e, enabled) => {
    app.setLoginItemSettings({ openAtLogin: Boolean(enabled) });
    return app.getLoginItemSettings().openAtLogin;
  });
  ipcMain.handle('quit-app', () => shutdownAndQuit());

  // Start backend automatically on launch and poll status every 5s
  startBackend();
  statusTimer = setInterval(broadcastStatus, 5000);
});

app.on('before-quit', async () => {
  isQuitting = true;
  if (backendProcess) {
    intentionalStop = true;
    try { backendProcess.kill('SIGTERM'); } catch (_) {}
  }
});
