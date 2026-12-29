const db = require('../db/database');

/**
 * Resolves the effective permission of a user on a folder by checking ownership
 * and walking up the folder hierarchy for inherited shares.
 * Returns: 'owner' | 'editor' | 'viewer' | null
 */
function getFolderPermission(userId, folderId, userRole = 'employee') {
  if (!folderId) return null;
  const folder = db.prepare('SELECT id, owner_id, parent_id FROM folders WHERE id = ?').get(folderId);
  if (!folder) return null;

  if (folder.owner_id === userId) return 'owner';

  let bestPerm = null;
  let currentId = folder.id;
  const visited = new Set();

  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const share = db.prepare(`
      SELECT permission FROM shares
      WHERE item_type = 'folder' AND item_id = ? AND shared_with = ?
    `).get(currentId, userId);

    if (share) {
      if (share.permission === 'editor') return 'editor';
      bestPerm = 'viewer';
    }

    const parent = db.prepare('SELECT parent_id, owner_id FROM folders WHERE id = ?').get(currentId);
    if (!parent) break;
    if (parent.owner_id === userId) return 'owner';
    currentId = parent.parent_id;
  }

  return bestPerm;
}

/**
 * Resolves the effective permission of a user on a file by checking ownership,
 * direct file shares, and ancestor folder shares.
 * Returns: 'owner' | 'editor' | 'viewer' | null
 */
function getFilePermission(userId, fileId, userRole = 'employee') {
  const file = db.prepare('SELECT id, owner_id, folder_id FROM files WHERE id = ?').get(fileId);
  if (!file) return null;

  if (file.owner_id === userId) return 'owner';

  let bestPerm = null;

  const directShare = db.prepare(`
    SELECT permission FROM shares
    WHERE item_type = 'file' AND item_id = ? AND shared_with = ?
  `).get(fileId, userId);

  if (directShare) {
    if (directShare.permission === 'editor') return 'editor';
    bestPerm = 'viewer';
  }

  if (file.folder_id) {
    const folderPerm = getFolderPermission(userId, file.folder_id, userRole);
    if (folderPerm === 'owner' || folderPerm === 'editor') return 'editor';
    if (folderPerm === 'viewer' && !bestPerm) bestPerm = 'viewer';
  }

  return bestPerm;
}

function canRead(perm) {
  return perm === 'owner' || perm === 'editor' || perm === 'viewer';
}

function canEdit(perm) {
  return perm === 'owner' || perm === 'editor';
}

function isOwner(perm) {
  return perm === 'owner';
}

module.exports = {
  getFolderPermission,
  getFilePermission,
  canRead,
  canEdit,
  isOwner,
};
