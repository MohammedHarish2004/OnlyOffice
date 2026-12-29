const express = require('express');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const db = require('../db/database');
const config = require('../config');
const upload = require('../middleware/upload');
const { authenticateToken, getClientIp } = require('../middleware/auth');
const { getFilePermission, getFolderPermission, canRead, canEdit, isOwner } = require('../utils/permissions');
const { logActivity } = require('../utils/activity');
const { getExtension, isOnlyOfficeSupported, isOnlyOfficeEditable, getPreviewCategory } = require('../utils/fileTypes');
const { getUniqueDiskFileName } = require('../utils/fileStorage');
const { markFolderTreeDeleted } = require('./folders');
const { emitDriveUpdate } = require('../utils/realtime');

const router = express.Router();

function permanentlyDeleteFileRecord(file) {
  const filePath = path.join(config.FILES_DIR, file.storage_name);
  if (fs.existsSync(filePath)) {
    try { fs.unlinkSync(filePath); } catch (_) {}
  }

  const versions = db.prepare('SELECT storage_name FROM file_versions WHERE file_id = ?').all(file.id);
  for (const v of versions) {
    const vPath = path.join(config.VERSIONS_DIR, v.storage_name);
    if (fs.existsSync(vPath)) {
      try { fs.unlinkSync(vPath); } catch (_) {}
    }
  }

  db.prepare("DELETE FROM shares WHERE item_type = 'file' AND item_id = ?").run(file.id);
  db.prepare('DELETE FROM files WHERE id = ?').run(file.id);
}

function permanentlyDeleteFolderTree(folderId) {
  const subFiles = db.prepare('SELECT * FROM files WHERE folder_id = ?').all(folderId);
  for (const f of subFiles) {
    permanentlyDeleteFileRecord(f);
  }
  const subFolders = db.prepare('SELECT id FROM folders WHERE parent_id = ?').all(folderId);
  for (const sf of subFolders) {
    permanentlyDeleteFolderTree(sf.id);
  }
  db.prepare("DELETE FROM shares WHERE item_type = 'folder' AND item_id = ?").run(folderId);
  db.prepare('DELETE FROM folders WHERE id = ?').run(folderId);
}

// POST /api/files/upload
router.post('/upload', authenticateToken, upload.array('files', 25), (req, res) => {
  const folderId = req.body?.folderId ? parseInt(req.body.folderId, 10) : null;
  const uploadedFiles = req.files || [];

  if (uploadedFiles.length === 0) {
    return res.status(400).json({ error: 'No files uploaded' });
  }

  if (folderId) {
    const folder = db.prepare('SELECT id, is_deleted FROM folders WHERE id = ?').get(folderId);
    if (!folder || folder.is_deleted) {
      uploadedFiles.forEach((f) => { try { fs.unlinkSync(f.path); } catch (_) {} });
      return res.status(404).json({ error: 'Target folder not found' });
    }
    const perm = getFolderPermission(req.user.id, folderId, req.user.role);
    if (!canEdit(perm)) {
      uploadedFiles.forEach((f) => { try { fs.unlinkSync(f.path); } catch (_) {} });
      return res.status(403).json({ error: 'You do not have permission to upload to this folder' });
    }
  }

  // Check storage quota
  const used = db.prepare('SELECT COALESCE(SUM(size), 0) AS total FROM files WHERE owner_id = ? AND is_deleted = 0').get(req.user.id).total;
  const incomingSize = uploadedFiles.reduce((acc, f) => acc + f.size, 0);
  if (used + incomingSize > req.user.storage_quota) {
    uploadedFiles.forEach((f) => { try { fs.unlinkSync(f.path); } catch (_) {} });
    return res.status(413).json({ error: 'Storage quota exceeded' });
  }

  const created = [];
  const insertStmt = db.prepare(`
    INSERT INTO files (name, storage_name, mime_type, extension, size, folder_id, owner_id, current_version, doc_key, updated_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
  `);

  for (const f of uploadedFiles) {
    const displayName = f.filename;
    const ext = getExtension(displayName);
    const docKey = uuidv4();
    const result = insertStmt.run(
      displayName,
      f.filename,
      f.mimetype || 'application/octet-stream',
      ext,
      f.size,
      folderId,
      req.user.id,
      docKey,
      req.user.id
    );

    const row = db.prepare('SELECT * FROM files WHERE id = ?').get(result.lastInsertRowid);
    created.push({
      ...row,
      item_type: 'file',
      permission: 'owner',
      onlyoffice_supported: isOnlyOfficeSupported(row.extension),
      onlyoffice_editable: isOnlyOfficeEditable(row.extension),
      preview_type: getPreviewCategory(row.extension),
    });

    logActivity({
      userId: req.user.id,
      action: 'file_uploaded',
      targetType: 'file',
      targetId: row.id,
      targetName: row.name,
      details: `${row.size} bytes`,
      ipAddress: getClientIp(req),
    });

    emitDriveUpdate({
      ownerId: row.owner_id,
      itemType: 'file',
      itemId: row.id,
      folderId: row.folder_id,
      action: 'file_uploaded',
      targetName: row.name,
      actorId: req.user.id,
      actorName: req.user.full_name || req.user.username,
    });
  }

  res.status(201).json({ files: created });
});

// GET /api/files/trash
router.get('/trash', authenticateToken, (req, res) => {
  const folders = db.prepare(`
    SELECT f.*, 'folder' AS item_type
    FROM folders f
    WHERE f.owner_id = ? AND f.is_deleted = 1
      AND (f.parent_id IS NULL OR f.parent_id NOT IN (SELECT id FROM folders WHERE is_deleted = 1))
    ORDER BY f.deleted_at DESC
  `).all(req.user.id);

  const files = db.prepare(`
    SELECT fl.*, 'file' AS item_type
    FROM files fl
    WHERE fl.owner_id = ? AND fl.is_deleted = 1
      AND (fl.folder_id IS NULL OR fl.folder_id NOT IN (SELECT id FROM folders WHERE is_deleted = 1))
    ORDER BY fl.deleted_at DESC
  `).all(req.user.id);

  res.json({ folders, files });
});

// POST /api/files/trash/restore
router.post('/trash/restore', authenticateToken, (req, res) => {
  const { itemType, itemId } = req.body || {};
  const id = parseInt(itemId, 10);

  if (itemType === 'folder') {
    const folder = db.prepare('SELECT * FROM folders WHERE id = ? AND is_deleted = 1').get(id);
    if (!folder) return res.status(404).json({ error: 'Folder not found in Trash' });
    if (folder.owner_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Permission denied' });
    }
    // If parent folder is deleted or missing, restore to root
    if (folder.parent_id) {
      const parent = db.prepare('SELECT is_deleted FROM folders WHERE id = ?').get(folder.parent_id);
      if (!parent || parent.is_deleted) {
        db.prepare('UPDATE folders SET parent_id = NULL WHERE id = ?').run(id);
      }
    }
    markFolderTreeDeleted(id, false);
    logActivity({ userId: req.user.id, action: 'folder_restored', targetType: 'folder', targetId: id, targetName: folder.name, ipAddress: getClientIp(req) });
    return res.json({ message: 'Folder restored' });
  }

  if (itemType === 'file') {
    const file = db.prepare('SELECT * FROM files WHERE id = ? AND is_deleted = 1').get(id);
    if (!file) return res.status(404).json({ error: 'File not found in Trash' });
    if (file.owner_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Permission denied' });
    }
    if (file.folder_id) {
      const parent = db.prepare('SELECT is_deleted FROM folders WHERE id = ?').get(file.folder_id);
      if (!parent || parent.is_deleted) {
        db.prepare('UPDATE files SET folder_id = NULL WHERE id = ?').run(id);
      }
    }
    db.prepare('UPDATE files SET is_deleted = 0, deleted_at = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(id);
    logActivity({ userId: req.user.id, action: 'file_restored', targetType: 'file', targetId: id, targetName: file.name, ipAddress: getClientIp(req) });
    return res.json({ message: 'File restored' });
  }

  res.status(400).json({ error: 'Invalid itemType' });
});

// DELETE /api/files/trash/empty
router.delete('/trash/empty', authenticateToken, (req, res) => {
  const deletedFiles = db.prepare('SELECT * FROM files WHERE owner_id = ? AND is_deleted = 1').all(req.user.id);
  for (const f of deletedFiles) {
    permanentlyDeleteFileRecord(f);
  }
  const deletedFolders = db.prepare('SELECT id FROM folders WHERE owner_id = ? AND is_deleted = 1').all(req.user.id);
  for (const fld of deletedFolders) {
    db.prepare("DELETE FROM shares WHERE item_type = 'folder' AND item_id = ?").run(fld.id);
    db.prepare('DELETE FROM folders WHERE id = ?').run(fld.id);
  }
  logActivity({ userId: req.user.id, action: 'trash_emptied', targetType: 'user', targetId: req.user.id, ipAddress: getClientIp(req) });
  res.json({ message: 'Trash emptied' });
});

// DELETE /api/files/trash/:itemType/:itemId
router.delete('/trash/:itemType/:itemId', authenticateToken, (req, res) => {
  const { itemType, itemId } = req.params;
  const id = parseInt(itemId, 10);

  if (itemType === 'file') {
    const file = db.prepare('SELECT * FROM files WHERE id = ? AND is_deleted = 1').get(id);
    if (!file) return res.status(404).json({ error: 'File not found in Trash' });
    if (file.owner_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Permission denied' });
    }
    permanentlyDeleteFileRecord(file);
    return res.json({ message: 'File permanently deleted' });
  }

  if (itemType === 'folder') {
    const folder = db.prepare('SELECT * FROM folders WHERE id = ? AND is_deleted = 1').get(id);
    if (!folder) return res.status(404).json({ error: 'Folder not found in Trash' });
    if (folder.owner_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Permission denied' });
    }
    permanentlyDeleteFolderTree(id);
    return res.json({ message: 'Folder permanently deleted' });
  }

  res.status(400).json({ error: 'Invalid itemType' });
});

// GET /api/files/:id/download
router.get('/:id/download', authenticateToken, (req, res) => {
  const fileId = parseInt(req.params.id, 10);
  const file = db.prepare('SELECT * FROM files WHERE id = ? AND is_deleted = 0').get(fileId);
  if (!file) return res.status(404).json({ error: 'File not found' });

  const perm = getFilePermission(req.user.id, fileId, req.user.role);
  if (!canRead(perm)) {
    return res.status(403).json({ error: 'You do not have permission to download this file' });
  }

  const filePath = path.join(config.FILES_DIR, file.storage_name);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'File missing on server disk' });
  }

  db.prepare('UPDATE files SET last_accessed_at = CURRENT_TIMESTAMP WHERE id = ?').run(fileId);
  logActivity({
    userId: req.user.id,
    action: 'file_downloaded',
    targetType: 'file',
    targetId: file.id,
    targetName: file.name,
    ipAddress: getClientIp(req),
  });

  res.download(filePath, file.name);
});

// GET /api/files/:id/preview
router.get('/:id/preview', authenticateToken, (req, res) => {
  const fileId = parseInt(req.params.id, 10);
  const file = db.prepare('SELECT * FROM files WHERE id = ? AND is_deleted = 0').get(fileId);
  if (!file) return res.status(404).json({ error: 'File not found' });

  const perm = getFilePermission(req.user.id, fileId, req.user.role);
  if (!canRead(perm)) {
    return res.status(403).json({ error: 'Permission denied' });
  }

  const filePath = path.join(config.FILES_DIR, file.storage_name);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'File missing on server disk' });
  }

  db.prepare('UPDATE files SET last_accessed_at = CURRENT_TIMESTAMP WHERE id = ?').run(fileId);
  res.setHeader('Content-Type', file.mime_type || 'application/octet-stream');
  res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`);
  fs.createReadStream(filePath).pipe(res);
});

// PATCH /api/files/:id/rename
router.patch('/:id/rename', authenticateToken, (req, res) => {
  const fileId = parseInt(req.params.id, 10);
  const trimmedName = (req.body?.name || '').trim();
  if (!trimmedName || /[\\/:*?"<>|]/.test(trimmedName)) {
    return res.status(400).json({ error: 'Invalid file name' });
  }

  const file = db.prepare('SELECT * FROM files WHERE id = ? AND is_deleted = 0').get(fileId);
  if (!file) return res.status(404).json({ error: 'File not found' });

  const perm = getFilePermission(req.user.id, fileId, req.user.role);
  if (!canEdit(perm)) {
    return res.status(403).json({ error: 'You do not have permission to rename this file' });
  }

  const oldName = file.name;
  const newExt = getExtension(trimmedName) || file.extension;
  const requestedName = getExtension(trimmedName) ? trimmedName : `${trimmedName}${file.extension}`;

  let finalName = requestedName;
  let newStorageName = file.storage_name;
  const oldPath = path.join(config.FILES_DIR, file.storage_name);
  if (fs.existsSync(oldPath) && requestedName !== file.storage_name) {
    newStorageName = getUniqueDiskFileName(config.FILES_DIR, requestedName);
    fs.renameSync(oldPath, path.join(config.FILES_DIR, newStorageName));
    finalName = newStorageName;
  }

  db.prepare(`
    UPDATE files SET name = ?, storage_name = ?, extension = ?, updated_at = CURRENT_TIMESTAMP, updated_by = ?
    WHERE id = ?
  `).run(finalName, newStorageName, newExt, req.user.id, fileId);

  logActivity({
    userId: req.user.id,
    action: 'file_renamed',
    targetType: 'file',
    targetId: fileId,
    targetName: finalName,
    details: `Renamed from "${oldName}" to "${finalName}"`,
    ipAddress: getClientIp(req),
  });

  res.json({ file: { ...file, name: finalName, extension: newExt } });
});

// PATCH /api/files/:id/move
router.patch('/:id/move', authenticateToken, (req, res) => {
  const fileId = parseInt(req.params.id, 10);
  const targetFolderId = req.body?.targetFolderId ? parseInt(req.body.targetFolderId, 10) : null;

  const file = db.prepare('SELECT * FROM files WHERE id = ? AND is_deleted = 0').get(fileId);
  if (!file) return res.status(404).json({ error: 'File not found' });

  const perm = getFilePermission(req.user.id, fileId, req.user.role);
  if (!canEdit(perm)) {
    return res.status(403).json({ error: 'You do not have permission to move this file' });
  }

  if (targetFolderId) {
    const target = db.prepare('SELECT id FROM folders WHERE id = ? AND is_deleted = 0').get(targetFolderId);
    if (!target) return res.status(404).json({ error: 'Target folder not found' });
    const targetPerm = getFolderPermission(req.user.id, targetFolderId, req.user.role);
    if (!canEdit(targetPerm)) {
      return res.status(403).json({ error: 'You do not have permission to move files into the target folder' });
    }
  } else if (!isOwner(perm)) {
    return res.status(403).json({ error: 'Only the owner can move a file to their root' });
  }

  db.prepare('UPDATE files SET folder_id = ?, updated_at = CURRENT_TIMESTAMP, updated_by = ? WHERE id = ?')
    .run(targetFolderId, req.user.id, fileId);

  logActivity({
    userId: req.user.id,
    action: 'file_moved',
    targetType: 'file',
    targetId: fileId,
    targetName: file.name,
    ipAddress: getClientIp(req),
  });

  res.json({ message: 'File moved' });
});

// DELETE /api/files/:id (move to trash)
router.delete('/:id', authenticateToken, (req, res) => {
  const fileId = parseInt(req.params.id, 10);
  const file = db.prepare('SELECT * FROM files WHERE id = ? AND is_deleted = 0').get(fileId);
  if (!file) return res.status(404).json({ error: 'File not found' });

  const perm = getFilePermission(req.user.id, fileId, req.user.role);
  if (!isOwner(perm) && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Only the file owner or administrator can delete this file' });
  }

  db.prepare('UPDATE files SET is_deleted = 1, deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
    .run(fileId);

  logActivity({
    userId: req.user.id,
    action: 'file_deleted',
    targetType: 'file',
    targetId: fileId,
    targetName: file.name,
    ipAddress: getClientIp(req),
  });

  emitDriveUpdate({
    ownerId: file.owner_id,
    itemType: 'file',
    itemId: fileId,
    folderId: file.folder_id,
    action: 'file_deleted',
    targetName: file.name,
    actorId: req.user.id,
  });

  res.json({ message: 'File moved to Trash' });
});

module.exports = router;
module.exports.permanentlyDeleteFileRecord = permanentlyDeleteFileRecord;
module.exports.permanentlyDeleteFolderTree = permanentlyDeleteFolderTree;
