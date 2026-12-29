const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../db/database');
const { authenticateToken, getClientIp } = require('../middleware/auth');
const { logActivity } = require('../utils/activity');
const { isOnlyOfficeSupported, isOnlyOfficeEditable, getPreviewCategory } = require('../utils/fileTypes');
const { emitShareUpdate } = require('../utils/realtime');

const router = express.Router();

function verifyShareManager(userId, userRole, itemType, itemId) {
  if (itemType === 'file') {
    const file = db.prepare('SELECT id, name, owner_id FROM files WHERE id = ? AND is_deleted = 0').get(itemId);
    if (!file) return { error: 'File not found', status: 404 };
    if (file.owner_id !== userId && userRole !== 'admin') return { error: 'Only the owner or admin can manage sharing', status: 403 };
    return { item: file };
  }
  if (itemType === 'folder') {
    const folder = db.prepare('SELECT id, name, owner_id FROM folders WHERE id = ? AND is_deleted = 0').get(itemId);
    if (!folder) return { error: 'Folder not found', status: 404 };
    if (folder.owner_id !== userId && userRole !== 'admin') return { error: 'Only the owner or admin can manage sharing', status: 403 };
    return { item: folder };
  }
  return { error: 'Invalid itemType', status: 400 };
}

// GET /api/sharing/shared-with-me
router.get('/shared-with-me', authenticateToken, (req, res) => {
  const sharedFolders = db.prepare(`
    SELECT f.*, s.permission, s.id AS share_id, u.full_name AS owner_name, su.full_name AS shared_by_name
    FROM shares s
    JOIN folders f ON f.id = s.item_id
    JOIN users u ON u.id = f.owner_id
    JOIN users su ON su.id = s.shared_by
    WHERE s.item_type = 'folder' AND s.shared_with = ? AND f.is_deleted = 0
    ORDER BY f.name COLLATE NOCASE ASC
  `).all(req.user.id).map((f) => ({ ...f, item_type: 'folder' }));

  const sharedFiles = db.prepare(`
    SELECT fl.*, s.permission, s.id AS share_id, u.full_name AS owner_name, su.full_name AS shared_by_name
    FROM shares s
    JOIN files fl ON fl.id = s.item_id
    JOIN users u ON u.id = fl.owner_id
    JOIN users su ON su.id = s.shared_by
    WHERE s.item_type = 'file' AND s.shared_with = ? AND fl.is_deleted = 0
    ORDER BY fl.updated_at DESC
  `).all(req.user.id).map((fl) => ({
    ...fl,
    item_type: 'file',
    onlyoffice_supported: isOnlyOfficeSupported(fl.extension),
    onlyoffice_editable: isOnlyOfficeEditable(fl.extension),
    preview_type: getPreviewCategory(fl.extension),
  }));

  res.json({ folders: sharedFolders, files: sharedFiles });
});

// GET /api/sharing/:itemType/:itemId
router.get('/:itemType/:itemId', authenticateToken, (req, res) => {
  const { itemType, itemId } = req.params;
  const id = parseInt(itemId, 10);
  const check = verifyShareManager(req.user.id, req.user.role, itemType, id);
  if (check.error) return res.status(check.status).json({ error: check.error });

  const shares = db.prepare(`
    SELECT s.id, s.item_type, s.item_id, s.permission, s.created_at,
           u.id AS user_id, u.username, u.full_name, u.email, u.department
    FROM shares s
    JOIN users u ON u.id = s.shared_with
    WHERE s.item_type = ? AND s.item_id = ?
    ORDER BY u.full_name ASC
  `).all(itemType, id);

  res.json({ item: check.item, shares });
});

// POST /api/sharing/:itemType/:itemId
router.post('/:itemType/:itemId', authenticateToken, (req, res) => {
  const { itemType, itemId } = req.params;
  const id = parseInt(itemId, 10);
  const { sharedWithUserId, permission } = req.body || {};

  if (!['viewer', 'editor'].includes(permission)) {
    return res.status(400).json({ error: 'Permission must be viewer or editor' });
  }

  const check = verifyShareManager(req.user.id, req.user.role, itemType, id);
  if (check.error) return res.status(check.status).json({ error: check.error });

  const targetUserId = parseInt(sharedWithUserId, 10);
  if (targetUserId === check.item.owner_id) {
    return res.status(400).json({ error: 'Cannot share an item with its own owner' });
  }

  const targetUser = db.prepare('SELECT id, username, full_name, is_active FROM users WHERE id = ?').get(targetUserId);
  if (!targetUser || !targetUser.is_active) {
    return res.status(404).json({ error: 'Target employee not found or inactive' });
  }

  db.prepare(`
    INSERT INTO shares (item_type, item_id, shared_by, shared_with, permission)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(item_type, item_id, shared_with)
    DO UPDATE SET permission = excluded.permission, shared_by = excluded.shared_by
  `).run(itemType, id, req.user.id, targetUserId, permission);

  // Rotate doc_key so ONLYOFFICE does not reuse a cached edit session after permission changes
  if (itemType === 'file') {
    db.prepare('UPDATE files SET doc_key = ? WHERE id = ?').run(uuidv4(), id);
  } else if (itemType === 'folder') {
    const folderFiles = db.prepare('SELECT id FROM files WHERE folder_id = ?').all(id);
    const rotStmt = db.prepare('UPDATE files SET doc_key = ? WHERE id = ?');
    for (const f of folderFiles) rotStmt.run(uuidv4(), f.id);
  }

  logActivity({
    userId: req.user.id,
    action: 'item_shared',
    targetType: itemType,
    targetId: id,
    targetName: check.item.name,
    details: `Shared with ${targetUser.full_name} (${targetUser.username}) as ${permission}`,
    ipAddress: getClientIp(req),
  });

  emitShareUpdate({
    ownerId: check.item.owner_id,
    targetUserId,
    itemType,
    itemId: id,
    itemName: check.item.name,
    permission,
    actorName: req.user.full_name || req.user.username,
    revoked: false,
  });

  res.status(201).json({ message: 'Shared successfully' });
});

// DELETE /api/sharing/revoke/:shareId
router.delete('/revoke/:shareId', authenticateToken, (req, res) => {
  const shareId = parseInt(req.params.shareId, 10);
  const share = db.prepare('SELECT * FROM shares WHERE id = ?').get(shareId);
  if (!share) return res.status(404).json({ error: 'Share record not found' });

  const check = verifyShareManager(req.user.id, req.user.role, share.item_type, share.item_id);
  if (check.error) return res.status(check.status).json({ error: check.error });

  db.prepare('DELETE FROM shares WHERE id = ?').run(shareId);

  if (share.item_type === 'file') {
    db.prepare('UPDATE files SET doc_key = ? WHERE id = ?').run(uuidv4(), share.item_id);
  }

  logActivity({
    userId: req.user.id,
    action: 'share_revoked',
    targetType: share.item_type,
    targetId: share.item_id,
    targetName: check.item.name,
    ipAddress: getClientIp(req),
  });

  emitShareUpdate({
    ownerId: check.item.owner_id,
    targetUserId: share.shared_with,
    itemType: share.item_type,
    itemId: share.item_id,
    itemName: check.item.name,
    actorName: req.user.full_name || req.user.username,
    revoked: true,
  });

  res.json({ message: 'Share removed' });
});

module.exports = router;
