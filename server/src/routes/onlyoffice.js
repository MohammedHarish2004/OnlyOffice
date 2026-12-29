const express = require('express');
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const { v4: uuidv4 } = require('uuid');
const db = require('../db/database');
const config = require('../config');
const { authenticateToken, getClientIp } = require('../middleware/auth');
const { getFilePermission, getFolderPermission, canRead, canEdit } = require('../utils/permissions');
const { getOnlyOfficeDocType, isOnlyOfficeEditable, getExtension } = require('../utils/fileTypes');
const { signOnlyOfficePayload, verifyOnlyOfficeToken, createBlankOfficeFile } = require('../utils/onlyoffice');
const { getUniqueDiskFileName } = require('../utils/fileStorage');
const { logActivity } = require('../utils/activity');
const { emitDriveUpdate } = require('../utils/realtime');

const router = express.Router();

function downloadUrlToFile(fileUrl, destPath) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(fileUrl);
    const client = parsed.protocol === 'https:' ? https : http;
    const req = client.get(fileUrl, (response) => {
      if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
        return downloadUrlToFile(response.headers.location, destPath).then(resolve).catch(reject);
      }
      if (response.statusCode !== 200) {
        return reject(new Error(`ONLYOFFICE download failed with status ${response.statusCode}`));
      }
      const out = fs.createWriteStream(destPath);
      response.pipe(out);
      out.on('finish', () => out.close(resolve));
      out.on('error', reject);
    });
    req.on('error', reject);
  });
}

// POST /api/onlyoffice/create - Create a new blank Office document
router.post('/create', authenticateToken, async (req, res) => {
  try {
    const { name, type, folderId } = req.body || {};
    if (!['docx', 'xlsx', 'pptx'].includes(type)) {
      return res.status(400).json({ error: 'Type must be docx, xlsx, or pptx' });
    }

    const rawName = (name || '').trim() || `Untitled.${type}`;
    const finalName = rawName.toLowerCase().endsWith(`.${type}`) ? rawName : `${rawName}.${type}`;
    if (/[\\/:*?"<>|]/.test(finalName)) {
      return res.status(400).json({ error: 'Invalid file name' });
    }

    const parsedFolderId = folderId ? parseInt(folderId, 10) : null;
    if (parsedFolderId) {
      const folder = db.prepare('SELECT id, is_deleted FROM folders WHERE id = ?').get(parsedFolderId);
      if (!folder || folder.is_deleted) return res.status(404).json({ error: 'Target folder not found' });
      const perm = getFolderPermission(req.user.id, parsedFolderId, req.user.role);
      if (!canEdit(perm)) return res.status(403).json({ error: 'Permission denied' });
    }

    const storageName = getUniqueDiskFileName(config.FILES_DIR, finalName);
    const destPath = path.join(config.FILES_DIR, storageName);
    await createBlankOfficeFile(destPath, type);
    const stats = fs.statSync(destPath);

    const mimeMap = {
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    };

    const docKey = uuidv4();
    const result = db.prepare(`
      INSERT INTO files (name, storage_name, mime_type, extension, size, folder_id, owner_id, current_version, doc_key, updated_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `).run(storageName, storageName, mimeMap[type], `.${type}`, stats.size, parsedFolderId, req.user.id, docKey, req.user.id);

    const created = db.prepare('SELECT * FROM files WHERE id = ?').get(result.lastInsertRowid);
    logActivity({
      userId: req.user.id,
      action: 'file_created',
      targetType: 'file',
      targetId: created.id,
      targetName: created.name,
      ipAddress: getClientIp(req),
    });

    res.status(201).json({ file: created });
  } catch (err) {
    console.error('Create Office file error:', err);
    res.status(500).json({ error: 'Failed to create document' });
  }
});

// GET /api/onlyoffice/config/:fileId
router.get('/config/:fileId', authenticateToken, (req, res) => {
  const fileId = parseInt(req.params.fileId, 10);
  const file = db.prepare('SELECT * FROM files WHERE id = ? AND is_deleted = 0').get(fileId);
  if (!file) return res.status(404).json({ error: 'File not found' });

  const perm = getFilePermission(req.user.id, fileId, req.user.role);
  if (!canRead(perm)) {
    return res.status(403).json({ error: 'You do not have permission to open this document' });
  }

  const ext = getExtension(file.name).replace('.', '');
  const documentType = getOnlyOfficeDocType(file.extension);
  if (!documentType) {
    return res.status(400).json({ error: 'This file format is not supported by ONLYOFFICE' });
  }

  const editable = canEdit(perm) && isOnlyOfficeEditable(file.extension);
  const mode = editable ? 'edit' : 'view';

  // Generate a short-lived signed token for ONLYOFFICE container to download the file
  const downloadToken = signOnlyOfficePayload({ fileId: file.id, purpose: 'onlyoffice_download' });
  const internalBase = config.APP_INTERNAL_URL.replace(/\/$/, '');
  const fileUrl = `${internalBase}/api/onlyoffice/download/${file.id}?token=${encodeURIComponent(downloadToken)}`;
  const callbackUrl = `${internalBase}/api/onlyoffice/callback/${file.id}`;

  const docConfig = {
    documentType,
    document: {
      fileType: ext,
      key: `${file.doc_key}_v${file.current_version}`,
      title: file.name,
      url: fileUrl,
      permissions: {
        edit: editable,
        download: true,
        print: true,
        review: editable,
        comment: editable,
      },
    },
    editorConfig: {
      mode,
      lang: 'en',
      callbackUrl,
      user: {
        id: String(req.user.id),
        name: req.user.full_name || req.user.username,
      },
      customization: {
        autosave: true,
        forcesave: true,
        compactHeader: false,
      },
    },
  };

  const token = signOnlyOfficePayload(docConfig);
  if (token) {
    docConfig.token = token;
  }

  // Derive ONLYOFFICE URL for the browser: if configured as localhost, swap with browser's request hostname for LAN access
  let clientOnlyOfficeUrl = config.ONLYOFFICE_URL;
  const reqHost = (req.headers.host || '').split(':')[0];
  if (reqHost && clientOnlyOfficeUrl.includes('localhost')) {
    clientOnlyOfficeUrl = clientOnlyOfficeUrl.replace('localhost', reqHost);
  }

  db.prepare('UPDATE files SET last_accessed_at = CURRENT_TIMESTAMP WHERE id = ?').run(fileId);

  res.json({
    config: docConfig,
    onlyofficeUrl: clientOnlyOfficeUrl,
    permission: perm,
    mode,
  });
});

// GET /api/onlyoffice/download/:fileId - Called by ONLYOFFICE Document Server container
router.get('/download/:fileId', (req, res) => {
  const fileId = parseInt(req.params.fileId, 10);
  const token = req.query.token || (req.headers.authorization || '').replace('Bearer ', '');

  try {
    const decoded = verifyOnlyOfficeToken(token);
    if (decoded !== true && decoded.fileId !== fileId) {
      return res.status(403).json({ error: 'Invalid file token' });
    }
  } catch (err) {
    return res.status(403).json({ error: 'Unauthorized ONLYOFFICE request' });
  }

  const file = db.prepare('SELECT * FROM files WHERE id = ? AND is_deleted = 0').get(fileId);
  if (!file) return res.status(404).json({ error: 'File not found' });

  const filePath = path.join(config.FILES_DIR, file.storage_name);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'File missing on disk' });

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  if (file.mime_type) res.setHeader('Content-Type', file.mime_type);
  res.sendFile(filePath);
});

// GET /api/onlyoffice/health - Check if ONLYOFFICE Document Server is reachable & healthy
router.get('/health', authenticateToken, async (req, res) => {
  const healthUrl = `${config.ONLYOFFICE_URL.replace(/\/$/, '')}/healthcheck`;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    const response = await fetch(healthUrl, { signal: controller.signal });
    clearTimeout(timeout);
    const text = (await response.text()).trim();
    const healthy = response.ok && text === 'true';
    return res.json({
      available: healthy,
      status: healthy ? 'healthy' : 'unhealthy',
      url: config.ONLYOFFICE_URL,
      response: text,
    });
  } catch (err) {
    return res.json({
      available: false,
      status: 'unreachable',
      url: config.ONLYOFFICE_URL,
      error: err.message,
    });
  }
});

// POST /api/onlyoffice/callback/:fileId - Called by ONLYOFFICE Document Server on save/close
router.post('/callback/:fileId', async (req, res) => {
  const fileId = parseInt(req.params.fileId, 10);
  let body = req.body || {};

  // Verify ONLYOFFICE JWT if configured
  if (config.ONLYOFFICE_JWT_SECRET) {
    const authHeader = req.headers.authorization || '';
    const headerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const token = body.token || headerToken;

    if (!token) {
      logActivity({
        action: 'document_save_failed',
        targetType: 'file',
        targetId: fileId,
        details: 'Missing ONLYOFFICE JWT token in callback',
        ipAddress: getClientIp(req),
      });
      return res.status(403).json({ error: 1 });
    }

    try {
      const decoded = verifyOnlyOfficeToken(token);
      if (decoded && typeof decoded === 'object') {
        body = decoded.payload ? decoded.payload : decoded;
      }
    } catch (err) {
      console.error('ONLYOFFICE callback JWT verification failed:', err.message);
      logActivity({
        action: 'document_save_failed',
        targetType: 'file',
        targetId: fileId,
        details: `JWT verification failed: ${err.message}`,
        ipAddress: getClientIp(req),
      });
      return res.status(403).json({ error: 1 });
    }
  }

  const status = body.status;

  // Status 3 or 7: ONLYOFFICE reported a document save error
  if (status === 3 || status === 7) {
    const file = db.prepare('SELECT id, name, owner_id FROM files WHERE id = ?').get(fileId);
    logActivity({
      userId: file?.owner_id || null,
      action: 'document_save_failed',
      targetType: 'file',
      targetId: fileId,
      targetName: file?.name || null,
      details: `ONLYOFFICE reported save error status ${status}`,
      ipAddress: getClientIp(req),
    });
    return res.json({ error: 0 });
  }

  // Status 2: Ready for saving, Status 6: MustForceSave (manual/autosave)
  if (status === 2 || status === 6) {
    const downloadUrl = body.url;
    if (!downloadUrl) {
      return res.json({ error: 0 });
    }

    const file = db.prepare('SELECT * FROM files WHERE id = ?').get(fileId);
    if (!file) {
      return res.json({ error: 0 });
    }

    const editorUserId = body.actions?.[0]?.userid ? parseInt(body.actions[0].userid, 10) : (body.users?.[0] ? parseInt(body.users[0], 10) : file.owner_id);

    // Enforce edit permission at save-time so downgraded viewers cannot overwrite the file
    if (!isNaN(editorUserId)) {
      const currentPerm = getFilePermission(editorUserId, file.id);
      if (!canEdit(currentPerm)) {
        logActivity({
          userId: editorUserId,
          action: 'document_save_failed',
          targetType: 'file',
          targetId: file.id,
          targetName: file.name,
          details: 'Save rejected: user permission is no longer editor',
        });
        return res.json({ error: 0 });
      }
    }

    try {
      const tempPath = path.join(config.TEMP_DIR, `oo_${file.id}_${Date.now()}${file.extension}`);
      await downloadUrlToFile(downloadUrl, tempPath);

      // Save current file to versions/ before overwriting
      const currentPath = path.join(config.FILES_DIR, file.storage_name);
      if (fs.existsSync(currentPath)) {
        const versionStorageName = `${file.id}_v${file.current_version}_${uuidv4()}${file.extension}`;
        const versionPath = path.join(config.VERSIONS_DIR, versionStorageName);
        fs.copyFileSync(currentPath, versionPath);

        db.prepare(`
          INSERT INTO file_versions (file_id, version_number, storage_name, size, created_by, comment)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(
          file.id,
          file.current_version,
          versionStorageName,
          file.size,
          file.updated_by || file.owner_id,
          status === 6 ? 'Force saved via ONLYOFFICE' : 'Saved via ONLYOFFICE'
        );
      }

      // Replace live file atomically
      fs.copyFileSync(tempPath, currentPath);
      try { fs.unlinkSync(tempPath); } catch (_) {}

      const newStats = fs.statSync(currentPath);
      const nextVersion = file.current_version + 1;
      const nextKey = status === 2 ? uuidv4() : file.doc_key;

      db.prepare(`
        UPDATE files
        SET size = ?, current_version = ?, doc_key = ?, updated_at = CURRENT_TIMESTAMP, updated_by = ?
        WHERE id = ?
      `).run(newStats.size, nextVersion, nextKey, isNaN(editorUserId) ? file.owner_id : editorUserId, file.id);

      logActivity({
        userId: isNaN(editorUserId) ? file.owner_id : editorUserId,
        action: 'document_modified',
        targetType: 'file',
        targetId: file.id,
        targetName: file.name,
        details: `Updated to version ${nextVersion}`,
      });

      emitDriveUpdate({
        ownerId: file.owner_id,
        itemType: 'file',
        itemId: file.id,
        folderId: file.folder_id,
        action: 'document_modified',
        targetName: file.name,
        actorId: isNaN(editorUserId) ? file.owner_id : editorUserId,
      });
    } catch (err) {
      console.error('ONLYOFFICE callback save error:', err);
      logActivity({
        userId: isNaN(editorUserId) ? file.owner_id : editorUserId,
        action: 'document_save_failed',
        targetType: 'file',
        targetId: file.id,
        targetName: file.name,
        details: err.message,
      });
      return res.json({ error: 1 });
    }
  }

  return res.json({ error: 0 });
});

module.exports = router;
