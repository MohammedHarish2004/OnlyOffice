const express = require('express');
const db = require('../db/database');
const { authenticateToken, getClientIp } = require('../middleware/auth');
const { getFolderPermission, canRead, canEdit, isOwner } = require('../utils/permissions');
const { logActivity } = require('../utils/activity');
const { isOnlyOfficeSupported, isOnlyOfficeEditable, getPreviewCategory } = require('../utils/fileTypes');
const { emitDriveUpdate } = require('../utils/realtime');

const router = express.Router();

function buildBreadcrumbs(folderId, userId, userRole) {
  const crumbs = [];
  let currentId = folderId;
  const visited = new Set();

  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const folder = db.prepare('SELECT id, name, parent_id, owner_id FROM folders WHERE id = ? AND is_deleted = 0').get(currentId);
    if (!folder) break;
    const perm = getFolderPermission(userId, folder.id, userRole);
    if (!canRead(perm)) break;
    crumbs.unshift({ id: folder.id, name: folder.name });
    currentId = folder.parent_id;
  }
  return crumbs;
}

function isDescendant(candidateParentId, folderId) {
  let currentId = candidateParentId;
  const visited = new Set();
  while (currentId && !visited.has(currentId)) {
    if (currentId === folderId) return true;
    visited.add(currentId);
    const row = db.prepare('SELECT parent_id FROM folders WHERE id = ?').get(currentId);
    currentId = row ? row.parent_id : null;
  }
  return false;
}

function markFolderTreeDeleted(folderId, deletedFlag) {
  const now = deletedFlag ? new Date().toISOString() : null;
  db.prepare('UPDATE folders SET is_deleted = ?, deleted_at = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
    .run(deletedFlag ? 1 : 0, now, folderId);
  db.prepare('UPDATE files SET is_deleted = ?, deleted_at = ?, updated_at = CURRENT_TIMESTAMP WHERE folder_id = ?')
    .run(deletedFlag ? 1 : 0, now, folderId);

  const children = db.prepare('SELECT id FROM folders WHERE parent_id = ?').all(folderId);
  for (const child of children) {
    markFolderTreeDeleted(child.id, deletedFlag);
  }
}

// GET /api/folders/tree - list user's non-deleted folders for move dialog
router.get('/tree', authenticateToken, (req, res) => {
  const folders = db.prepare(`
    SELECT id, name, parent_id
    FROM folders
    WHERE owner_id = ? AND is_deleted = 0
    ORDER BY name COLLATE NOCASE ASC
  `).all(req.user.id);
  res.json({ folders });
});

// GET /api/folders/contents?folderId=...&sort=name&order=asc
router.get('/contents', authenticateToken, (req, res) => {
  const folderId = req.query.folderId ? parseInt(req.query.folderId, 10) : null;
  const sortField = ['name', 'size', 'updated_at', 'extension'].includes(req.query.sort) ? req.query.sort : 'name';
  const sortOrder = req.query.order === 'desc' ? 'DESC' : 'ASC';

  let currentFolder = null;
  let currentPermission = 'owner';

  if (folderId) {
    currentFolder = db.prepare(`
      SELECT f.*, u.full_name AS owner_name
      FROM folders f
      JOIN users u ON u.id = f.owner_id
      WHERE f.id = ? AND f.is_deleted = 0
    `).get(folderId);

    if (!currentFolder) {
      return res.status(404).json({ error: 'Folder not found' });
    }

    currentPermission = getFolderPermission(req.user.id, folderId, req.user.role);
    if (!canRead(currentPermission)) {
      return res.status(403).json({ error: 'You do not have permission to access this folder' });
    }
  }

  let folders;
  let files;

  if (folderId) {
    folders = db.prepare(`
      SELECT f.*, u.full_name AS owner_name,
        (SELECT COUNT(*) FROM shares s WHERE s.item_type = 'folder' AND s.item_id = f.id) AS share_count
      FROM folders f
      JOIN users u ON u.id = f.owner_id
      WHERE f.parent_id = ? AND f.is_deleted = 0
      ORDER BY f.name COLLATE NOCASE ${sortField === 'name' ? sortOrder : 'ASC'}
    `).all(folderId);

    const fileOrderBy = sortField === 'name'
      ? `fl.name COLLATE NOCASE ${sortOrder}`
      : `fl.${sortField} ${sortOrder}`;

    files = db.prepare(`
      SELECT fl.*, u.full_name AS owner_name, uu.full_name AS updated_by_name,
        (SELECT COUNT(*) FROM shares s WHERE s.item_type = 'file' AND s.item_id = fl.id) AS share_count
      FROM files fl
      JOIN users u ON u.id = fl.owner_id
      LEFT JOIN users uu ON uu.id = fl.updated_by
      WHERE fl.folder_id = ? AND fl.is_deleted = 0
      ORDER BY ${fileOrderBy}
    `).all(folderId);
  } else {
    folders = db.prepare(`
      SELECT f.*, u.full_name AS owner_name,
        (SELECT COUNT(*) FROM shares s WHERE s.item_type = 'folder' AND s.item_id = f.id) AS share_count
      FROM folders f
      JOIN users u ON u.id = f.owner_id
      WHERE f.owner_id = ? AND f.parent_id IS NULL AND f.is_deleted = 0
      ORDER BY f.name COLLATE NOCASE ${sortField === 'name' ? sortOrder : 'ASC'}
    `).all(req.user.id);

    const fileOrderBy = sortField === 'name'
      ? `fl.name COLLATE NOCASE ${sortOrder}`
      : `fl.${sortField} ${sortOrder}`;

    files = db.prepare(`
      SELECT fl.*, u.full_name AS owner_name, uu.full_name AS updated_by_name,
        (SELECT COUNT(*) FROM shares s WHERE s.item_type = 'file' AND s.item_id = fl.id) AS share_count
      FROM files fl
      JOIN users u ON u.id = fl.owner_id
      LEFT JOIN users uu ON uu.id = fl.updated_by
      WHERE fl.owner_id = ? AND fl.folder_id IS NULL AND fl.is_deleted = 0
      ORDER BY ${fileOrderBy}
    `).all(req.user.id);
  }

  const enrichedFolders = folders.map((f) => ({
    ...f,
    item_type: 'folder',
    permission: f.owner_id === req.user.id ? 'owner' : currentPermission,
  }));

  const enrichedFiles = files.map((fl) => ({
    ...fl,
    item_type: 'file',
    permission: fl.owner_id === req.user.id ? 'owner' : currentPermission,
    onlyoffice_supported: isOnlyOfficeSupported(fl.extension),
    onlyoffice_editable: isOnlyOfficeEditable(fl.extension),
    preview_type: getPreviewCategory(fl.extension),
  }));

  const breadcrumbs = folderId ? buildBreadcrumbs(folderId, req.user.id, req.user.role) : [];

  res.json({
    folder: currentFolder,
    permission: currentPermission,
    breadcrumbs,
    folders: enrichedFolders,
    files: enrichedFiles,
  });
});

// POST /api/folders
router.post('/', authenticateToken, (req, res) => {
  const { name, parentId } = req.body || {};
  const trimmedName = (name || '').trim();
  if (!trimmedName || /[\\/:*?"<>|]/.test(trimmedName)) {
    return res.status(400).json({ error: 'Invalid folder name' });
  }

  const parsedParentId = parentId ? parseInt(parentId, 10) : null;
  if (parsedParentId) {
    const parent = db.prepare('SELECT id, is_deleted FROM folders WHERE id = ?').get(parsedParentId);
    if (!parent || parent.is_deleted) {
      return res.status(404).json({ error: 'Parent folder not found' });
    }
    const perm = getFolderPermission(req.user.id, parsedParentId, req.user.role);
    if (!canEdit(perm)) {
      return res.status(403).json({ error: 'You do not have permission to create folders here' });
    }
  }

  // Prevent duplicate folder name in same parent
  const dup = parsedParentId
    ? db.prepare('SELECT id FROM folders WHERE parent_id = ? AND name = ? COLLATE NOCASE AND is_deleted = 0').get(parsedParentId, trimmedName)
    : db.prepare('SELECT id FROM folders WHERE owner_id = ? AND parent_id IS NULL AND name = ? COLLATE NOCASE AND is_deleted = 0').get(req.user.id, trimmedName);

  if (dup) {
    return res.status(409).json({ error: 'A folder with this name already exists here' });
  }

  const result = db.prepare(`
    INSERT INTO folders (name, parent_id, owner_id)
    VALUES (?, ?, ?)
  `).run(trimmedName, parsedParentId, req.user.id);

  const created = db.prepare('SELECT * FROM folders WHERE id = ?').get(result.lastInsertRowid);

  logActivity({
    userId: req.user.id,
    action: 'folder_created',
    targetType: 'folder',
    targetId: created.id,
    targetName: created.name,
    ipAddress: getClientIp(req),
  });

  emitDriveUpdate({
    ownerId: created.owner_id,
    itemType: 'folder',
    itemId: created.id,
    folderId: created.parent_id,
    action: 'folder_created',
    targetName: created.name,
    actorId: req.user.id,
    actorName: req.user.full_name || req.user.username,
  });

  res.status(201).json({ folder: { ...created, item_type: 'folder', permission: 'owner' } });
});

// PATCH /api/folders/:id/rename
router.patch('/:id/rename', authenticateToken, (req, res) => {
  const folderId = parseInt(req.params.id, 10);
  const trimmedName = (req.body?.name || '').trim();
  if (!trimmedName || /[\\/:*?"<>|]/.test(trimmedName)) {
    return res.status(400).json({ error: 'Invalid folder name' });
  }

  const folder = db.prepare('SELECT * FROM folders WHERE id = ? AND is_deleted = 0').get(folderId);
  if (!folder) return res.status(404).json({ error: 'Folder not found' });

  const perm = getFolderPermission(req.user.id, folderId, req.user.role);
  if (!canEdit(perm)) {
    return res.status(403).json({ error: 'You do not have permission to rename this folder' });
  }

  const oldName = folder.name;
  db.prepare('UPDATE folders SET name = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(trimmedName, folderId);

  logActivity({
    userId: req.user.id,
    action: 'folder_renamed',
    targetType: 'folder',
    targetId: folderId,
    targetName: trimmedName,
    details: `Renamed from "${oldName}" to "${trimmedName}"`,
    ipAddress: getClientIp(req),
  });

  res.json({ folder: { ...folder, name: trimmedName } });
});

// PATCH /api/folders/:id/move
router.patch('/:id/move', authenticateToken, (req, res) => {
  const folderId = parseInt(req.params.id, 10);
  const targetParentId = req.body?.targetParentId ? parseInt(req.body.targetParentId, 10) : null;

  const folder = db.prepare('SELECT * FROM folders WHERE id = ? AND is_deleted = 0').get(folderId);
  if (!folder) return res.status(404).json({ error: 'Folder not found' });

  const perm = getFolderPermission(req.user.id, folderId, req.user.role);
  if (!canEdit(perm)) {
    return res.status(403).json({ error: 'You do not have permission to move this folder' });
  }

  if (targetParentId) {
    if (targetParentId === folderId || isDescendant(targetParentId, folderId)) {
      return res.status(400).json({ error: 'Cannot move a folder into itself or its subfolder' });
    }
    const target = db.prepare('SELECT id FROM folders WHERE id = ? AND is_deleted = 0').get(targetParentId);
    if (!target) return res.status(404).json({ error: 'Target folder not found' });
    const targetPerm = getFolderPermission(req.user.id, targetParentId, req.user.role);
    if (!canEdit(targetPerm)) {
      return res.status(403).json({ error: 'You do not have permission to move items into the target folder' });
    }
  } else if (folder.owner_id !== req.user.id) {
    return res.status(403).json({ error: 'Only the owner can move a folder to their root' });
  }

  db.prepare('UPDATE folders SET parent_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
    .run(targetParentId, folderId);

  logActivity({
    userId: req.user.id,
    action: 'folder_moved',
    targetType: 'folder',
    targetId: folderId,
    targetName: folder.name,
    ipAddress: getClientIp(req),
  });

  res.json({ message: 'Folder moved' });
});

// DELETE /api/folders/:id (move to trash)
router.delete('/:id', authenticateToken, (req, res) => {
  const folderId = parseInt(req.params.id, 10);
  const folder = db.prepare('SELECT * FROM folders WHERE id = ? AND is_deleted = 0').get(folderId);
  if (!folder) return res.status(404).json({ error: 'Folder not found' });

  const perm = getFolderPermission(req.user.id, folderId, req.user.role);
  if (!isOwner(perm) && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Only the folder owner or administrator can delete this folder' });
  }

  markFolderTreeDeleted(folderId, true);

  logActivity({
    userId: req.user.id,
    action: 'folder_deleted',
    targetType: 'folder',
    targetId: folderId,
    targetName: folder.name,
    ipAddress: getClientIp(req),
  });

  emitDriveUpdate({
    ownerId: folder.owner_id,
    itemType: 'folder',
    itemId: folderId,
    folderId: folder.parent_id,
    action: 'folder_deleted',
    targetName: folder.name,
    actorId: req.user.id,
  });

  res.json({ message: 'Folder moved to Trash' });
});

module.exports = router;
module.exports.markFolderTreeDeleted = markFolderTreeDeleted;
