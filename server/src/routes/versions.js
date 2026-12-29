const express = require('express');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const db = require('../db/database');
const config = require('../config');
const { authenticateToken, getClientIp } = require('../middleware/auth');
const { getFilePermission, canRead, canEdit, isOwner } = require('../utils/permissions');
const { logActivity } = require('../utils/activity');

const router = express.Router();

// GET /api/versions/:fileId
router.get('/:fileId', authenticateToken, (req, res) => {
  const fileId = parseInt(req.params.fileId, 10);
  const file = db.prepare(`
    SELECT f.*, u.full_name AS updated_by_name
    FROM files f
    LEFT JOIN users u ON u.id = f.updated_by
    WHERE f.id = ? AND f.is_deleted = 0
  `).get(fileId);
  if (!file) return res.status(404).json({ error: 'File not found' });

  const perm = getFilePermission(req.user.id, fileId, req.user.role);
  if (!canRead(perm)) return res.status(403).json({ error: 'Permission denied' });

  const versions = db.prepare(`
    SELECT v.*, u.full_name AS created_by_name
    FROM file_versions v
    LEFT JOIN users u ON u.id = v.created_by
    WHERE v.file_id = ?
    ORDER BY v.version_number DESC
  `).all(fileId);

  res.json({
    file: {
      id: file.id,
      name: file.name,
      current_version: file.current_version,
      size: file.size,
      updated_at: file.updated_at,
      updated_by_name: file.updated_by_name,
      permission: perm,
    },
    versions,
  });
});

// GET /api/versions/download/:versionId
router.get('/download/:versionId', authenticateToken, (req, res) => {
  const versionId = parseInt(req.params.versionId, 10);
  const version = db.prepare(`
    SELECT v.*, f.name AS file_name, f.extension
    FROM file_versions v
    JOIN files f ON f.id = v.file_id
    WHERE v.id = ? AND f.is_deleted = 0
  `).get(versionId);

  if (!version) return res.status(404).json({ error: 'Version not found' });

  const perm = getFilePermission(req.user.id, version.file_id, req.user.role);
  if (!canRead(perm)) return res.status(403).json({ error: 'Permission denied' });

  const vPath = path.join(config.VERSIONS_DIR, version.storage_name);
  if (!fs.existsSync(vPath)) return res.status(404).json({ error: 'Version file missing on disk' });

  const baseName = path.basename(version.file_name, version.extension);
  const downloadName = `${baseName}_v${version.version_number}${version.extension}`;
  res.download(vPath, downloadName);
});

// POST /api/versions/restore/:versionId
router.post('/restore/:versionId', authenticateToken, (req, res) => {
  const versionId = parseInt(req.params.versionId, 10);
  const version = db.prepare(`
    SELECT v.*, f.id AS fid, f.name, f.storage_name AS live_storage_name, f.extension,
           f.current_version, f.size AS live_size, f.updated_by, f.owner_id
    FROM file_versions v
    JOIN files f ON f.id = v.file_id
    WHERE v.id = ? AND f.is_deleted = 0
  `).get(versionId);

  if (!version) return res.status(404).json({ error: 'Version not found' });

  const perm = getFilePermission(req.user.id, version.file_id, req.user.role);
  if (!canEdit(perm)) return res.status(403).json({ error: 'You do not have permission to restore versions' });

  const vPath = path.join(config.VERSIONS_DIR, version.storage_name);
  if (!fs.existsSync(vPath)) return res.status(404).json({ error: 'Version file missing on disk' });

  const livePath = path.join(config.FILES_DIR, version.live_storage_name);

  // Archive current live file before restoring
  if (fs.existsSync(livePath)) {
    const archiveName = `${version.fid}_v${version.current_version}_${uuidv4()}${version.extension}`;
    fs.copyFileSync(livePath, path.join(config.VERSIONS_DIR, archiveName));
    db.prepare(`
      INSERT INTO file_versions (file_id, version_number, storage_name, size, created_by, comment)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      version.fid,
      version.current_version,
      archiveName,
      version.live_size,
      version.updated_by || version.owner_id,
      `Auto-saved before restoring v${version.version_number}`
    );
  }

  fs.copyFileSync(vPath, livePath);
  const newStats = fs.statSync(livePath);
  const nextVersion = version.current_version + 1;

  db.prepare(`
    UPDATE files
    SET size = ?, current_version = ?, doc_key = ?, updated_at = CURRENT_TIMESTAMP, updated_by = ?
    WHERE id = ?
  `).run(newStats.size, nextVersion, uuidv4(), req.user.id, version.fid);

  logActivity({
    userId: req.user.id,
    action: 'version_restored',
    targetType: 'file',
    targetId: version.fid,
    targetName: version.name,
    details: `Restored version ${version.version_number} as v${nextVersion}`,
    ipAddress: getClientIp(req),
  });

  res.json({ message: `Restored version ${version.version_number} as v${nextVersion}` });
});

// DELETE /api/versions/:versionId
router.delete('/:versionId', authenticateToken, (req, res) => {
  const versionId = parseInt(req.params.versionId, 10);
  const version = db.prepare(`
    SELECT v.*, f.name AS file_name
    FROM file_versions v
    JOIN files f ON f.id = v.file_id
    WHERE v.id = ?
  `).get(versionId);
  if (!version) return res.status(404).json({ error: 'Version not found' });

  const perm = getFilePermission(req.user.id, version.file_id, req.user.role);
  if (!isOwner(perm) && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Only the file owner or administrator can delete versions' });
  }

  const vPath = path.join(config.VERSIONS_DIR, version.storage_name);
  if (fs.existsSync(vPath)) {
    try { fs.unlinkSync(vPath); } catch (_) {}
  }

  db.prepare('DELETE FROM file_versions WHERE id = ?').run(versionId);

  logActivity({
    userId: req.user.id,
    action: 'version_deleted',
    targetType: 'file',
    targetId: version.file_id,
    targetName: version.file_name,
    details: `Deleted version ${version.version_number}`,
    ipAddress: getClientIp(req),
  });

  res.json({ message: `Version ${version.version_number} deleted` });
});

module.exports = router;
