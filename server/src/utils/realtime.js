const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const config = require('../config');
const db = require('../db/database');

let io = null;

function initSocket(httpServer) {
  io = new Server(httpServer, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
    },
  });

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.query?.token;
    if (!token) return next(new Error('Authentication required'));
    try {
      const payload = jwt.verify(token, config.JWT_SECRET);
      const user = db.prepare('SELECT id, username, full_name, role, is_active FROM users WHERE id = ?').get(payload.userId);
      if (!user || !user.is_active) return next(new Error('Unauthorized'));
      socket.user = user;
      next();
    } catch {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket) => {
    socket.join(`user:${socket.user.id}`);
    if (socket.user.role === 'admin') {
      socket.join('admins');
    }
  });

  return io;
}

function getRelevantUserIds(ownerId, itemType, itemId, folderId) {
  const ids = new Set();
  if (ownerId) ids.add(ownerId);

  if (itemType && itemId) {
    const direct = db.prepare('SELECT shared_with FROM shares WHERE item_type = ? AND item_id = ?').all(itemType, itemId);
    direct.forEach((r) => ids.add(r.shared_with));
  }

  let currentFolderId = folderId || (itemType === 'folder' ? itemId : null);
  const visited = new Set();
  while (currentFolderId && !visited.has(currentFolderId)) {
    visited.add(currentFolderId);
    const fld = db.prepare('SELECT owner_id, parent_id FROM folders WHERE id = ?').get(currentFolderId);
    if (!fld) break;
    ids.add(fld.owner_id);
    const fShares = db.prepare("SELECT shared_with FROM shares WHERE item_type = 'folder' AND item_id = ?").all(currentFolderId);
    fShares.forEach((r) => ids.add(r.shared_with));
    currentFolderId = fld.parent_id;
  }

  return Array.from(ids);
}

function emitDriveUpdate({ ownerId, itemType, itemId, folderId, action, targetName, actorId, actorName }) {
  if (!io) return;
  const userIds = getRelevantUserIds(ownerId, itemType, itemId, folderId);
  const payload = { action, itemType, itemId, folderId, targetName, actorId, actorName, timestamp: Date.now() };
  for (const uid of userIds) {
    io.to(`user:${uid}`).emit('drive:update', payload);
  }
}

function emitShareUpdate({ ownerId, targetUserId, itemType, itemId, itemName, permission, actorName, revoked = false }) {
  if (!io) return;
  const payload = {
    action: revoked ? 'share_revoked' : 'item_shared',
    itemType,
    itemId,
    targetName: itemName,
    permission,
    actorName,
    timestamp: Date.now(),
  };
  if (ownerId) io.to(`user:${ownerId}`).emit('drive:update', payload);
  if (targetUserId) {
    io.to(`user:${targetUserId}`).emit('drive:update', payload);
    io.to(`user:${targetUserId}`).emit('share:notification', payload);
  }
}

module.exports = {
  initSocket,
  emitDriveUpdate,
  emitShareUpdate,
};
