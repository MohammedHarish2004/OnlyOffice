const express = require('express');
const db = require('../db/database');
const { authenticateToken } = require('../middleware/auth');
const { isOnlyOfficeSupported, isOnlyOfficeEditable, getPreviewCategory } = require('../utils/fileTypes');
const { getFilePermission, getFolderPermission } = require('../utils/permissions');

const router = express.Router();

function enrichFile(fl, userId, userRole) {
  return {
    ...fl,
    item_type: 'file',
    permission: fl.owner_id === userId ? 'owner' : getFilePermission(userId, fl.id, userRole),
    onlyoffice_supported: isOnlyOfficeSupported(fl.extension),
    onlyoffice_editable: isOnlyOfficeEditable(fl.extension),
    preview_type: getPreviewCategory(fl.extension),
  };
}

// GET /api/search?q=term
router.get('/', authenticateToken, (req, res) => {
  const q = (req.query.q || '').trim();
  if (!q) return res.json({ folders: [], files: [] });

  const pattern = `%${q}%`;

  const candidateFolders = db.prepare(`
    SELECT f.*, u.full_name AS owner_name
    FROM folders f
    JOIN users u ON u.id = f.owner_id
    WHERE f.is_deleted = 0 AND f.name LIKE ? COLLATE NOCASE
    ORDER BY f.name COLLATE NOCASE ASC
    LIMIT 50
  `).all(pattern);

  const folders = [];
  for (const fld of candidateFolders) {
    const perm = getFolderPermission(req.user.id, fld.id, req.user.role);
    if (perm) folders.push({ ...fld, item_type: 'folder', permission: perm });
  }

  const candidateFiles = db.prepare(`
    SELECT fl.*, u.full_name AS owner_name
    FROM files fl
    JOIN users u ON u.id = fl.owner_id
    WHERE fl.is_deleted = 0 AND fl.name LIKE ? COLLATE NOCASE
    ORDER BY fl.updated_at DESC
    LIMIT 100
  `).all(pattern);

  const files = [];
  for (const fl of candidateFiles) {
    const perm = getFilePermission(req.user.id, fl.id, req.user.role);
    if (perm) files.push(enrichFile(fl, req.user.id, req.user.role));
  }

  res.json({ folders, files });
});

// GET /api/search/recent
router.get('/recent', authenticateToken, (req, res) => {
  const rows = db.prepare(`
    SELECT DISTINCT fl.*, u.full_name AS owner_name
    FROM files fl
    JOIN users u ON u.id = fl.owner_id
    LEFT JOIN shares s ON s.item_type = 'file' AND s.item_id = fl.id AND s.shared_with = ?
    WHERE fl.is_deleted = 0 AND (fl.owner_id = ? OR s.shared_with = ?)
    ORDER BY COALESCE(fl.last_accessed_at, fl.updated_at) DESC
    LIMIT 40
  `).all(req.user.id, req.user.id, req.user.id);

  res.json({ files: rows.map((r) => enrichFile(r, req.user.id, req.user.role)) });
});

// GET /api/search/dashboard
router.get('/dashboard', authenticateToken, (req, res) => {
  const usage = db.prepare(`
    SELECT COALESCE(SUM(size), 0) AS used_bytes, COUNT(*) AS file_count
    FROM files WHERE owner_id = ? AND is_deleted = 0
  `).get(req.user.id);

  const folderCount = db.prepare(`
    SELECT COUNT(*) AS count FROM folders WHERE owner_id = ? AND is_deleted = 0
  `).get(req.user.id).count;

  const sharedCount = db.prepare(`
    SELECT COUNT(*) AS count FROM shares WHERE shared_with = ?
  `).get(req.user.id).count;

  const recentFiles = db.prepare(`
    SELECT DISTINCT fl.*, u.full_name AS owner_name
    FROM files fl
    JOIN users u ON u.id = fl.owner_id
    LEFT JOIN shares s ON s.item_type = 'file' AND s.item_id = fl.id AND s.shared_with = ?
    WHERE fl.is_deleted = 0 AND (fl.owner_id = ? OR s.shared_with = ?)
    ORDER BY COALESCE(fl.last_accessed_at, fl.updated_at) DESC
    LIMIT 8
  `).all(req.user.id, req.user.id, req.user.id).map((r) => enrichFile(r, req.user.id, req.user.role));

  const recentUploads = db.prepare(`
    SELECT fl.*, u.full_name AS owner_name
    FROM files fl
    JOIN users u ON u.id = fl.owner_id
    WHERE fl.owner_id = ? AND fl.is_deleted = 0
    ORDER BY fl.created_at DESC
    LIMIT 6
  `).all(req.user.id).map((r) => enrichFile(r, req.user.id, req.user.role));

  const sharedWithMe = db.prepare(`
    SELECT fl.*, s.permission, u.full_name AS owner_name
    FROM shares s
    JOIN files fl ON fl.id = s.item_id
    JOIN users u ON u.id = fl.owner_id
    WHERE s.item_type = 'file' AND s.shared_with = ? AND fl.is_deleted = 0
    ORDER BY s.created_at DESC
    LIMIT 6
  `).all(req.user.id).map((r) => enrichFile(r, req.user.id, req.user.role));

  res.json({
    stats: {
      used_bytes: usage.used_bytes,
      quota_bytes: req.user.storage_quota,
      file_count: usage.file_count,
      folder_count: folderCount,
      shared_count: sharedCount,
    },
    recentFiles,
    recentUploads,
    sharedWithMe,
  });
});

// GET /api/search/my-activity
router.get('/my-activity', authenticateToken, (req, res) => {
  const limit = Math.min(parseInt(req.query.limit || '100', 10), 500);
  const logs = db.prepare(`
    SELECT * FROM activity_logs
    WHERE user_id = ?
    ORDER BY created_at DESC, id DESC
    LIMIT ?
  `).all(req.user.id, limit);
  res.json({ logs });
});

// DELETE /api/search/my-activity/:id
router.delete('/my-activity/:id', authenticateToken, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const info = db.prepare('DELETE FROM activity_logs WHERE id = ? AND user_id = ?').run(id, req.user.id);
  if (info.changes === 0) return res.status(404).json({ error: 'Activity record not found' });
  res.json({ message: 'Activity deleted' });
});

// DELETE /api/search/my-activity
router.delete('/my-activity', authenticateToken, (req, res) => {
  db.prepare('DELETE FROM activity_logs WHERE user_id = ?').run(req.user.id);
  res.json({ message: 'Activity history cleared' });
});

module.exports = router;
