const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const DEFAULT_STORAGE_DIR = path.join(ROOT_DIR, 'storage');
const STORAGE_CONFIG_FILE = path.join(ROOT_DIR, 'storage-location.json');

let configuredStorageDir = DEFAULT_STORAGE_DIR;
if (fs.existsSync(STORAGE_CONFIG_FILE)) {
  try {
    const parsed = JSON.parse(fs.readFileSync(STORAGE_CONFIG_FILE, 'utf8'));
    if (parsed && parsed.storagePath) {
      configuredStorageDir = path.resolve(parsed.storagePath);
    }
  } catch (err) {
    console.error('Failed to read storage-location.json:', err.message);
  }
}

const STORAGE_DIR = configuredStorageDir;
const driveRoot = path.parse(STORAGE_DIR).root;
const isCustomPath = STORAGE_DIR.toLowerCase() !== DEFAULT_STORAGE_DIR.toLowerCase();
const STORAGE_MISSING = isCustomPath && (!fs.existsSync(driveRoot) || !fs.existsSync(STORAGE_DIR));

const FILES_DIR = path.join(STORAGE_DIR, 'files');
const VERSIONS_DIR = path.join(STORAGE_DIR, 'versions');
const BACKUPS_DIR = path.join(STORAGE_DIR, 'backups');
const TEMP_DIR = path.join(STORAGE_DIR, 'temp');
const DB_PATH = path.join(STORAGE_DIR, 'onedrive.db');
const CLIENT_DIST_DIR = path.join(ROOT_DIR, 'client', 'dist');

if (!STORAGE_MISSING) {
  [STORAGE_DIR, FILES_DIR, VERSIONS_DIR, BACKUPS_DIR, TEMP_DIR].forEach((dir) => {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  });
} else {
  console.error(`\n[WARNING] Configured storage location is MISSING: ${STORAGE_DIR}\n`);
}

const PORT = parseInt(process.env.PORT || '3000', 10);

module.exports = {
  ROOT_DIR,
  DEFAULT_STORAGE_DIR,
  STORAGE_CONFIG_FILE,
  STORAGE_DIR,
  STORAGE_MISSING,
  FILES_DIR,
  VERSIONS_DIR,
  BACKUPS_DIR,
  TEMP_DIR,
  DB_PATH,
  CLIENT_DIST_DIR,
  PORT,
  HOST: process.env.HOST || '0.0.0.0',
  JWT_SECRET: process.env.JWT_SECRET || 'local-onedrive-dev-secret-key-2026',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  ONLYOFFICE_URL: process.env.ONLYOFFICE_URL || 'http://localhost:8080',
  ONLYOFFICE_JWT_SECRET: process.env.ONLYOFFICE_JWT_SECRET || 'local-onedrive-onlyoffice-secret',
  APP_INTERNAL_URL: process.env.APP_INTERNAL_URL || `http://host.docker.internal:${PORT}`,
  DEFAULT_ADMIN_USER: process.env.DEFAULT_ADMIN_USER || 'admin',
  DEFAULT_ADMIN_PASSWORD: process.env.DEFAULT_ADMIN_PASSWORD || 'admin123',
  MAX_FILE_SIZE_BYTES: parseInt(process.env.MAX_FILE_SIZE_MB || '500', 10) * 1024 * 1024,
};
