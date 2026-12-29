const express = require('express');
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');
const { execFileSync, execFile } = require('child_process');
const archiver = require('archiver');
const db = require('../db/database');
const config = require('../config');
const { authenticateToken, requireAdmin, getClientIp } = require('../middleware/auth');
const { logActivity } = require('../utils/activity');
const { emitShareUpdate } = require('../utils/realtime');

const router = express.Router();

router.use(authenticateToken, requireAdmin);

function getDirSize(dirPath) {
  if (!fs.existsSync(dirPath)) return 0;
  let total = 0;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) total += getDirSize(full);
    else total += fs.statSync(full).size;
  }
  return total;
}

// GET /api/admin/users
router.get('/users', (req, res) => {
  const users = db.prepare(`
    SELECT u.id, u.username, u.email, u.full_name, u.role, u.department, u.is_active, u.storage_quota, u.created_at,
           COALESCE((SELECT SUM(f.size) FROM files f WHERE f.owner_id = u.id AND f.is_deleted = 0), 0) AS storage_used,
           (SELECT COUNT(*) FROM files f WHERE f.owner_id = u.id AND f.is_deleted = 0) AS file_count
    FROM users u
    ORDER BY u.role ASC, u.full_name ASC
  `).all();
  res.json({ users });
});

// POST /api/admin/users
router.post('/users', (req, res) => {
  const { username, password, fullName, email, department, role, storageQuotaGb } = req.body || {};
  const cleanUser = (username || '').trim().toLowerCase();
  if (!cleanUser || !password || password.length < 6 || !fullName) {
    return res.status(400).json({ error: 'Username, full name, and password (min 6 chars) are required' });
  }

  const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(cleanUser);
  if (existing) {
    return res.status(409).json({ error: 'Username already exists' });
  }

  const hash = bcrypt.hashSync(password, 10);
  const quotaBytes = (parseFloat(storageQuotaGb) || 10) * 1024 * 1024 * 1024;
  const userRole = role === 'admin' ? 'admin' : 'employee';

  const result = db.prepare(`
    INSERT INTO users (username, email, full_name, password_hash, role, department, is_active, storage_quota)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?)
  `).run(cleanUser, (email || '').trim() || null, fullName.trim(), hash, userRole, (department || '').trim(), quotaBytes);

  logActivity({
    userId: req.user.id,
    action: 'user_created',
    targetType: 'user',
    targetId: result.lastInsertRowid,
    targetName: cleanUser,
    details: `Role: ${userRole}`,
    ipAddress: getClientIp(req),
  });

  res.status(201).json({ id: result.lastInsertRowid, message: 'Employee account created' });
});

// PATCH /api/admin/users/:id
router.patch('/users/:id', (req, res) => {
  const userId = parseInt(req.params.id, 10);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user) return res.status(404).json({ error: 'User not found' });

  const { fullName, email, department, role, isActive, storageQuotaGb } = req.body || {};

  if (userId === req.user.id && isActive === false) {
    return res.status(400).json({ error: 'You cannot disable your own admin account' });
  }

  const nextName = fullName !== undefined ? fullName.trim() : user.full_name;
  const nextEmail = email !== undefined ? (email.trim() || null) : user.email;
  const nextDept = department !== undefined ? department.trim() : user.department;
  const nextRole = role === 'admin' || role === 'employee' ? role : user.role;
  const nextActive = isActive !== undefined ? (isActive ? 1 : 0) : user.is_active;
  const nextQuota = storageQuotaGb !== undefined ? parseFloat(storageQuotaGb) * 1024 * 1024 * 1024 : user.storage_quota;

  db.prepare(`
    UPDATE users
    SET full_name = ?, email = ?, department = ?, role = ?, is_active = ?, storage_quota = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(nextName, nextEmail, nextDept, nextRole, nextActive, nextQuota, userId);

  logActivity({
    userId: req.user.id,
    action: nextActive === 0 && user.is_active === 1 ? 'user_disabled' : 'user_updated',
    targetType: 'user',
    targetId: userId,
    targetName: user.username,
    ipAddress: getClientIp(req),
  });

  res.json({ message: 'Employee updated' });
});

// POST /api/admin/users/:id/reset-password
router.post('/users/:id/reset-password', (req, res) => {
  const userId = parseInt(req.params.id, 10);
  const { newPassword } = req.body || {};
  if (!newPassword || newPassword.length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters' });
  }

  const user = db.prepare('SELECT id, username FROM users WHERE id = ?').get(userId);
  if (!user) return res.status(404).json({ error: 'User not found' });

  const hash = bcrypt.hashSync(newPassword, 10);
  db.prepare('UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(hash, userId);

  logActivity({
    userId: req.user.id,
    action: 'password_reset',
    targetType: 'user',
    targetId: userId,
    targetName: user.username,
    ipAddress: getClientIp(req),
  });

  res.json({ message: 'Password reset successfully' });
});

// GET /api/admin/shares
router.get('/shares', (req, res) => {
  const shares = db.prepare(`
    SELECT s.id, s.item_type, s.item_id, s.permission, s.created_at,
           sb.full_name AS shared_by_name,
           sw.full_name AS shared_with_name, sw.username AS shared_with_username,
           CASE
             WHEN s.item_type = 'file' THEN (SELECT name FROM files WHERE id = s.item_id)
             ELSE (SELECT name FROM folders WHERE id = s.item_id)
           END AS item_name
    FROM shares s
    JOIN users sb ON sb.id = s.shared_by
    JOIN users sw ON sw.id = s.shared_with
    ORDER BY s.created_at DESC
  `).all();
  res.json({ shares });
});

// DELETE /api/admin/shares/:id
router.delete('/shares/:id', (req, res) => {
  const shareId = parseInt(req.params.id, 10);
  const share = db.prepare('SELECT * FROM shares WHERE id = ?').get(shareId);
  db.prepare('DELETE FROM shares WHERE id = ?').run(shareId);
  logActivity({
    userId: req.user.id,
    action: 'admin_share_revoked',
    targetType: 'share',
    targetId: shareId,
    ipAddress: getClientIp(req),
  });
  if (share) {
    emitShareUpdate({
      ownerId: share.shared_by,
      targetUserId: share.shared_with,
      itemType: share.item_type,
      itemId: share.item_id,
      itemName: 'Shared item',
      actorName: req.user.full_name || req.user.username,
      revoked: true,
    });
  }
  res.json({ message: 'Share removed' });
});

// GET /api/admin/stats
router.get('/stats', (req, res) => {
  const totalUsers = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  const activeUsers = db.prepare('SELECT COUNT(*) AS count FROM users WHERE is_active = 1').get().count;
  const totalFiles = db.prepare('SELECT COUNT(*) AS count FROM files WHERE is_deleted = 0').get().count;
  const totalFolders = db.prepare('SELECT COUNT(*) AS count FROM folders WHERE is_deleted = 0').get().count;
  const totalShares = db.prepare('SELECT COUNT(*) AS count FROM shares').get().count;
  const totalVersions = db.prepare('SELECT COUNT(*) AS count FROM file_versions').get().count;

  const liveBytes = getDirSize(config.FILES_DIR);
  const versionsBytes = getDirSize(config.VERSIONS_DIR);
  const backupsBytes = getDirSize(config.BACKUPS_DIR);

  res.json({
    totalUsers,
    activeUsers,
    totalFiles,
    totalFolders,
    totalShares,
    totalVersions,
    storage: {
      liveBytes,
      versionsBytes,
      backupsBytes,
      totalBytes: liveBytes + versionsBytes + backupsBytes,
    },
  });
});

// GET /api/admin/activity
router.get('/activity', (req, res) => {
  const limit = Math.min(parseInt(req.query.limit || '100', 10), 500);
  const logs = db.prepare(`
    SELECT a.*, u.username, u.full_name
    FROM activity_logs a
    LEFT JOIN users u ON u.id = a.user_id
    ORDER BY a.created_at DESC, a.id DESC
    LIMIT ?
  `).all(limit);
  res.json({ logs });
});

// DELETE /api/admin/activity/:id
router.delete('/activity/:id', (req, res) => {
  const id = parseInt(req.params.id, 10);
  db.prepare('DELETE FROM activity_logs WHERE id = ?').run(id);
  res.json({ message: 'Activity entry deleted' });
});

// DELETE /api/admin/activity
router.delete('/activity', (req, res) => {
  db.prepare('DELETE FROM activity_logs').run();
  res.json({ message: 'All activity history cleared' });
});

// POST /api/admin/backup
router.post('/backup', async (req, res) => {
  try {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupName = `onedrive-backup-${timestamp}.zip`;
    const backupPath = path.join(config.BACKUPS_DIR, backupName);
    const dbSnapshotPath = path.join(config.TEMP_DIR, `db-snap-${Date.now()}.db`);

    // Consistent online SQLite backup
    await db.backup(dbSnapshotPath);

    await new Promise((resolve, reject) => {
      const output = fs.createWriteStream(backupPath);
      const archive = archiver('zip', { zlib: { level: 6 } });
      output.on('close', resolve);
      archive.on('error', reject);
      archive.pipe(output);

      archive.file(dbSnapshotPath, { name: 'onedrive.db' });
      if (fs.existsSync(config.FILES_DIR)) archive.directory(config.FILES_DIR, 'files');
      if (fs.existsSync(config.VERSIONS_DIR)) archive.directory(config.VERSIONS_DIR, 'versions');
      archive.finalize();
    });

    try { fs.unlinkSync(dbSnapshotPath); } catch (_) {}

    const stats = fs.statSync(backupPath);
    logActivity({
      userId: req.user.id,
      action: 'backup_created',
      targetType: 'backup',
      targetName: backupName,
      details: `${stats.size} bytes`,
      ipAddress: getClientIp(req),
    });

    res.status(201).json({ name: backupName, size: stats.size, created_at: stats.birthtime });
  } catch (err) {
    console.error('Backup error:', err);
    res.status(500).json({ error: 'Failed to create backup' });
  }
});

// GET /api/admin/backups
router.get('/backups', (req, res) => {
  if (!fs.existsSync(config.BACKUPS_DIR)) return res.json({ backups: [] });
  const files = fs.readdirSync(config.BACKUPS_DIR)
    .filter((f) => f.endsWith('.zip'))
    .map((name) => {
      const st = fs.statSync(path.join(config.BACKUPS_DIR, name));
      return { name, size: st.size, created_at: st.mtime };
    })
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  res.json({ backups: files });
});

// GET /api/admin/backups/:filename/download
router.get('/backups/:filename/download', (req, res) => {
  const safeName = path.basename(req.params.filename);
  const fullPath = path.join(config.BACKUPS_DIR, safeName);
  if (!fs.existsSync(fullPath)) return res.status(404).json({ error: 'Backup not found' });
  res.download(fullPath, safeName);
});

// DELETE /api/admin/backups/:filename
router.delete('/backups/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  const fullPath = path.join(config.BACKUPS_DIR, safeName);
  if (!fs.existsSync(fullPath)) return res.status(404).json({ error: 'Backup not found' });
  fs.unlinkSync(fullPath);
  res.json({ message: 'Backup deleted' });
});

function getAvailableDrives() {
  try {
    const out = execFileSync(
      'powershell',
      ['-NoProfile', '-Command', 'Get-PSDrive -PSProvider FileSystem | Select-Object Name, Root, Used, Free | ConvertTo-Json -Compress'],
      { windowsHide: true, timeout: 5000 }
    ).toString().trim();
    const parsed = JSON.parse(out || '[]');
    const list = Array.isArray(parsed) ? parsed : [parsed];
    return list.filter((d) => d && d.Root).map((d) => ({
      name: d.Name,
      root: d.Root,
      usedBytes: d.Used || 0,
      freeBytes: d.Free || 0,
    }));
  } catch {
    return [];
  }
}

function copyDirRecursive(src, dest) {
  if (!fs.existsSync(src)) return;
  if (!fs.existsSync(dest)) fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDirRecursive(s, d);
    else fs.copyFileSync(s, d);
  }
}

// GET /api/admin/storage-location
router.get('/storage-location', (req, res) => {
  const exists = !config.STORAGE_MISSING && fs.existsSync(config.STORAGE_DIR);
  res.json({
    currentPath: config.STORAGE_DIR,
    defaultPath: config.DEFAULT_STORAGE_DIR,
    exists,
    missing: config.STORAGE_MISSING || !exists,
    drives: getAvailableDrives(),
  });
});

// GET /api/admin/browse-dirs?path=D:\
router.get('/browse-dirs', (req, res) => {
  const target = req.query.path ? path.resolve(String(req.query.path)) : config.STORAGE_DIR;
  if (!fs.existsSync(target)) {
    return res.status(404).json({ error: 'Directory not found' });
  }
  try {
    const entries = fs.readdirSync(target, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith('$') && e.name !== 'System Volume Information')
      .map((e) => ({ name: e.name, path: path.join(target, e.name) }))
      .sort((a, b) => a.name.localeCompare(b.name));
    res.json({ current: target, parent: path.dirname(target), directories: entries });
  } catch (err) {
    res.status(403).json({ error: 'Cannot access directory: ' + err.message });
  }
});

// POST /api/admin/browse-dirs/mkdir
router.post('/browse-dirs/mkdir', (req, res) => {
  const { parentPath, name } = req.body || {};
  const cleanName = (name || '').trim();
  if (!parentPath || !cleanName || /[\\/:*?"<>|]/.test(cleanName)) {
    return res.status(400).json({ error: 'Invalid folder name' });
  }
  const fullPath = path.join(path.resolve(String(parentPath)), cleanName);
  try {
    if (!fs.existsSync(fullPath)) fs.mkdirSync(fullPath, { recursive: true });
    res.status(201).json({ path: fullPath, name: cleanName });
  } catch (err) {
    res.status(403).json({ error: 'Cannot create folder: ' + err.message });
  }
});

// POST /api/admin/pick-folder - Opens native Windows FolderBrowserDialog on the central PC
router.post('/pick-folder', (req, res) => {
  const psScript = `
Add-Type -AssemblyName System.Windows.Forms
$dlg = New-Object System.Windows.Forms.FolderBrowserDialog
$dlg.Description = "Select Office Drive Storage Folder (SSD or Local Drive)"
$dlg.ShowNewFolderButton = $true
$dlg.SelectedPath = "${config.STORAGE_DIR.replace(/\\/g, '\\\\')}"
$owner = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true }
$result = $dlg.ShowDialog($owner)
$owner.Dispose()
if ($result -eq [System.Windows.Forms.DialogResult]::OK) {
  Write-Output $dlg.SelectedPath
}
`;
  execFile('powershell', ['-NoProfile', '-STA', '-Command', psScript], { timeout: 120000 }, (err, stdout) => {
    if (err) {
      return res.status(500).json({ error: 'Could not open Windows folder picker: ' + err.message });
    }
    const picked = (stdout || '').trim();
    if (!picked) {
      return res.json({ canceled: true });
    }
    res.json({ canceled: false, path: picked });
  });
});

// POST /api/admin/storage-location
router.post('/storage-location', async (req, res) => {
  const rawPath = (req.body?.newPath || '').trim();
  if (!rawPath || !path.isAbsolute(rawPath)) {
    return res.status(400).json({ error: 'Please provide a valid absolute folder path (e.g. D:\\OfficeDriveStorage)' });
  }

  const newPath = path.resolve(rawPath);
  if (newPath.toLowerCase() === config.STORAGE_DIR.toLowerCase()) {
    return res.status(400).json({ error: 'New storage location is the same as the current location' });
  }

  const driveRoot = path.parse(newPath).root;
  if (!fs.existsSync(driveRoot)) {
    return res.status(400).json({ error: `Drive ${driveRoot} does not exist or is disconnected` });
  }

  try {
    ['', 'files', 'versions', 'backups', 'temp'].forEach((sub) => {
      const p = sub ? path.join(newPath, sub) : newPath;
      if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
    });

    // Test write access
    const probe = path.join(newPath, `.write_test_${Date.now()}`);
    fs.writeFileSync(probe, 'ok');
    fs.unlinkSync(probe);

    // Migrate existing DB and files if current storage is present
    if (!config.STORAGE_MISSING && fs.existsSync(config.STORAGE_DIR)) {
      const targetDb = path.join(newPath, 'onedrive.db');
      await db.backup(targetDb);
      copyDirRecursive(config.FILES_DIR, path.join(newPath, 'files'));
      copyDirRecursive(config.VERSIONS_DIR, path.join(newPath, 'versions'));
      copyDirRecursive(config.BACKUPS_DIR, path.join(newPath, 'backups'));
    }

    fs.writeFileSync(config.STORAGE_CONFIG_FILE, JSON.stringify({ storagePath: newPath }, null, 2));

    res.json({
      message: 'Storage location updated and all files & database migrated. Server is restarting...',
      newPath,
      restarting: true,
    });

    // Restart server process cleanly so Electron auto-restarts it on the new SSD DB
    setTimeout(() => process.exit(0), 600);
  } catch (err) {
    console.error('Storage migration error:', err);
    res.status(500).json({ error: 'Failed to migrate storage: ' + err.message });
  }
});

module.exports = router;
