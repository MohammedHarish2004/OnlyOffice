const express = require('express');
const http = require('http');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');
const fs = require('fs');
const os = require('os');
const config = require('./config');
const { seedDefaultAdmin, migrateUuidDiskNames } = require('./db/seed');
const { initSocket } = require('./utils/realtime');

const authRoutes = require('./routes/auth');
const folderRoutes = require('./routes/folders');
const fileRoutes = require('./routes/files');
const sharingRoutes = require('./routes/sharing');
const onlyofficeRoutes = require('./routes/onlyoffice');
const versionRoutes = require('./routes/versions');
const searchRoutes = require('./routes/search');
const adminRoutes = require('./routes/admin');

seedDefaultAdmin();
migrateUuidDiskNames();

const app = express();

// Security headers (relaxed CSP/frame options so ONLYOFFICE iframe & LAN HTTP work smoothly)
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: false,
    crossOriginResourcePolicy: false,
    xFrameOptions: false,
  })
);

app.use(cors());
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true }));

// API Routes
app.get('/api/health', (req, res) => {
  res.json({
    status: config.STORAGE_MISSING ? 'storage_missing' : 'ok',
    storageMissing: config.STORAGE_MISSING,
    storagePath: config.STORAGE_DIR,
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/folders', folderRoutes);
app.use('/api/files', fileRoutes);
app.use('/api/sharing', sharingRoutes);
app.use('/api/onlyoffice', onlyofficeRoutes);
app.use('/api/versions', versionRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/admin', adminRoutes);

// Serve built React frontend in production
if (fs.existsSync(config.CLIENT_DIST_DIR)) {
  app.use(express.static(config.CLIENT_DIST_DIR));
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api/')) {
      return res.status(404).json({ error: 'API endpoint not found' });
    }
    res.sendFile(path.join(config.CLIENT_DIST_DIR, 'index.html'));
  });
}

// Global error handler
app.use((err, req, res, next) => {
  console.error('Server error:', err);
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'File exceeds maximum upload size limit' });
  }
  res.status(500).json({ error: err.message || 'Internal server error' });
});

function getLanIps() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

const server = http.createServer(app);
initSocket(server);

server.listen(config.PORT, config.HOST, () => {
  console.log(`\n=== Local OneDrive Server Running ===`);
  console.log(`Local:   http://localhost:${config.PORT}`);
  for (const ip of getLanIps()) {
    console.log(`Network: http://${ip}:${config.PORT}`);
  }
  console.log(`Storage: ${config.STORAGE_DIR}`);
  console.log(`ONLYOFFICE URL: ${config.ONLYOFFICE_URL}\n`);
});
