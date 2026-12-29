const api = window.officeDriveAPI;

const overallBadge = document.getElementById('overall-badge');
const backendStatus = document.getElementById('backend-status');
const backendSub = document.getElementById('backend-sub');
const dbStatus = document.getElementById('db-status');
const dbSub = document.getElementById('db-sub');
const dockerStatus = document.getElementById('docker-status');
const dockerSub = document.getElementById('docker-sub');
const ooStatus = document.getElementById('oo-status');
const ooSub = document.getElementById('oo-sub');
const employeeUrlEl = document.getElementById('employee-url');
const lanListEl = document.getElementById('lan-list');
const logsBody = document.getElementById('logs-body');
const chkAutostart = document.getElementById('chk-autostart');

let currentEmployeeUrl = 'http://localhost:3000';

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
}

function renderStatus(s) {
  if (!s) return;

  const badgeMap = {
    ready: ['System Ready', 'badge-ready'],
    partial: ['Partial (ONLYOFFICE Offline)', 'badge-partial'],
    starting: ['Starting...', 'badge-starting'],
    stopped: ['Stopped', 'badge-stopped'],
  };
  const [label, cls] = badgeMap[s.overall] || ['Unknown', 'badge-stopped'];
  overallBadge.textContent = label;
  overallBadge.className = `badge ${cls}`;

  // Backend
  if (s.backend.healthy) {
    backendStatus.textContent = 'Running';
    backendStatus.className = 'card-value ok';
    backendSub.textContent = `Listening on port ${s.port}`;
  } else if (s.backend.running) {
    backendStatus.textContent = 'Starting...';
    backendStatus.className = 'card-value warn';
    backendSub.textContent = s.backend.error || 'Waiting for healthcheck';
  } else {
    backendStatus.textContent = 'Stopped';
    backendStatus.className = 'card-value err';
    backendSub.textContent = s.backend.error || 'Not running';
  }

  // Database
  if (s.database.exists) {
    dbStatus.textContent = 'Connected';
    dbStatus.className = 'card-value ok';
    dbSub.textContent = `Size: ${formatBytes(s.database.sizeBytes)}`;
  } else {
    dbStatus.textContent = 'Not Initialized';
    dbStatus.className = 'card-value warn';
    dbSub.textContent = 'Created on first backend start';
  }

  // Docker
  if (s.docker.running) {
    dockerStatus.textContent = 'Running';
    dockerStatus.className = 'card-value ok';
    dockerSub.textContent = `Engine v${s.docker.version}`;
  } else if (s.docker.guiRunning) {
    dockerStatus.textContent = 'Engine Starting';
    dockerStatus.className = 'card-value warn';
    dockerSub.textContent = s.docker.error || 'Waiting for Linux Engine';
  } else {
    dockerStatus.textContent = 'Stopped';
    dockerStatus.className = 'card-value err';
    dockerSub.textContent = s.docker.error || 'Not running';
  }

  // ONLYOFFICE
  if (s.onlyoffice.available) {
    ooStatus.textContent = 'Healthy';
    ooStatus.className = 'card-value ok';
    ooSub.textContent = `Port ${s.onlyofficePort} (/healthcheck = true)`;
  } else if (s.onlyoffice.containerRunning) {
    ooStatus.textContent = 'Starting...';
    ooStatus.className = 'card-value warn';
    ooSub.textContent = s.onlyoffice.error || 'Warming up';
  } else {
    ooStatus.textContent = 'Unavailable';
    ooStatus.className = 'card-value err';
    ooSub.textContent = s.onlyoffice.error || 'Container stopped';
  }

  // LAN IP
  currentEmployeeUrl = s.employeeUrl;
  employeeUrlEl.textContent = s.employeeUrl;
  lanListEl.textContent = s.lanIps.length > 0
    ? 'Detected IPs: ' + s.lanIps.map((i) => `${i.address} (${i.name})`).join(', ')
    : 'No active LAN adapter detected (using localhost)';
}

function appendLog(line) {
  logsBody.textContent += (logsBody.textContent ? '\n' : '') + line;
  logsBody.scrollTop = logsBody.scrollHeight;
}

document.getElementById('btn-start-all').addEventListener('click', () => api.startAll());
document.getElementById('btn-restart-backend').addEventListener('click', () => api.restartBackend());
document.getElementById('btn-stop-backend').addEventListener('click', () => api.stopBackend());
document.getElementById('btn-start-oo').addEventListener('click', () => api.startOnlyOffice());
document.getElementById('btn-restart-oo').addEventListener('click', () => api.restartOnlyOffice());
document.getElementById('btn-open-app').addEventListener('click', () => api.openLocalApp());
document.getElementById('btn-open-storage').addEventListener('click', () => api.openStorageFolder());
document.getElementById('btn-refresh-ip').addEventListener('click', () => api.refreshLanIp());
document.getElementById('btn-copy-url').addEventListener('click', () => {
  navigator.clipboard.writeText(currentEmployeeUrl);
});
document.getElementById('btn-clear-logs').addEventListener('click', async () => {
  await api.clearLogs();
  logsBody.textContent = '';
});
document.getElementById('btn-quit').addEventListener('click', () => api.quitApp());
chkAutostart.addEventListener('change', (e) => api.setAutoStart(e.target.checked));

api.onStatusUpdate(renderStatus);
api.onLogLine(appendLog);

(async () => {
  const [status, logs, autoStart] = await Promise.all([
    api.getStatus(),
    api.getLogs(),
    api.getAutoStart(),
  ]);
  renderStatus(status);
  logsBody.textContent = logs.join('\n');
  logsBody.scrollTop = logsBody.scrollHeight;
  chkAutostart.checked = Boolean(autoStart);
})();
