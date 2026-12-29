const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');
const db = require('./database');
const config = require('../config');
const { getUniqueDiskFileName } = require('../utils/fileStorage');

function seedDefaultAdmin() {
  const existingAdmin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
  if (!existingAdmin) {
    const hash = bcrypt.hashSync(config.DEFAULT_ADMIN_PASSWORD, 10);
    db.prepare(`
      INSERT INTO users (username, email, full_name, password_hash, role, department, is_active)
      VALUES (?, ?, ?, ?, 'admin', 'IT Administration', 1)
    `).run(config.DEFAULT_ADMIN_USER, 'admin@office.local', 'Office Administrator', hash);
    console.log(`Default admin created (username: ${config.DEFAULT_ADMIN_USER})`);
  }
}

function migrateUuidDiskNames() {
  if (config.STORAGE_MISSING || !fs.existsSync(config.FILES_DIR)) return;
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
  const rows = db.prepare('SELECT id, name, storage_name FROM files').all();
  for (const row of rows) {
    if (uuidRegex.test(row.storage_name) && row.name && row.storage_name !== row.name) {
      const oldPath = path.join(config.FILES_DIR, row.storage_name);
      if (fs.existsSync(oldPath)) {
        const targetName = getUniqueDiskFileName(config.FILES_DIR, row.name);
        const newPath = path.join(config.FILES_DIR, targetName);
        try {
          fs.renameSync(oldPath, newPath);
          db.prepare('UPDATE files SET storage_name = ?, name = ? WHERE id = ?').run(targetName, targetName, row.id);
          console.log(`Migrated disk file: ${row.storage_name} -> ${targetName}`);
        } catch (err) {
          console.error(`Failed to migrate disk file ${row.storage_name}:`, err.message);
        }
      }
    }
  }
}

module.exports = { seedDefaultAdmin, migrateUuidDiskNames };
