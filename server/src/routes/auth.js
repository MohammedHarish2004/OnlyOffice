const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db/database');
const config = require('../config');
const { authenticateToken, getClientIp } = require('../middleware/auth');
const { logActivity } = require('../utils/activity');

const router = express.Router();

// POST /api/auth/login
router.post('/login', (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required' });
  }

  const user = db.prepare(`
    SELECT id, username, email, full_name, password_hash, role, department, is_active, storage_quota
    FROM users WHERE username = ?
  `).get(username.trim());

  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid username or password' });
  }

  if (!user.is_active) {
    return res.status(403).json({ error: 'Your account has been disabled. Contact your administrator.' });
  }

  const token = jwt.sign(
    { userId: user.id, role: user.role },
    config.JWT_SECRET,
    { expiresIn: config.JWT_EXPIRES_IN }
  );

  logActivity({
    userId: user.id,
    action: 'login',
    targetType: 'user',
    targetId: user.id,
    targetName: user.username,
    ipAddress: getClientIp(req),
  });

  const { password_hash, ...safeUser } = user;
  res.json({ token, user: safeUser });
});

// GET /api/auth/me
router.get('/me', authenticateToken, (req, res) => {
  const used = db.prepare(`
    SELECT COALESCE(SUM(size), 0) AS used_bytes
    FROM files WHERE owner_id = ? AND is_deleted = 0
  `).get(req.user.id);

  res.json({
    user: {
      ...req.user,
      storage_used: used.used_bytes,
    },
  });
});

// POST /api/auth/change-password
router.post('/change-password', authenticateToken, (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!currentPassword || !newPassword || newPassword.length < 6) {
    return res.status(400).json({ error: 'Current password and a new password (min 6 chars) are required' });
  }

  const user = db.prepare('SELECT id, password_hash FROM users WHERE id = ?').get(req.user.id);
  if (!bcrypt.compareSync(currentPassword, user.password_hash)) {
    return res.status(400).json({ error: 'Current password is incorrect' });
  }

  const newHash = bcrypt.hashSync(newPassword, 10);
  db.prepare('UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(newHash, req.user.id);

  logActivity({
    userId: req.user.id,
    action: 'password_changed',
    targetType: 'user',
    targetId: req.user.id,
    targetName: req.user.username,
    ipAddress: getClientIp(req),
  });

  res.json({ message: 'Password updated successfully' });
});

// GET /api/auth/employees (list active employees for sharing autocomplete)
router.get('/employees', authenticateToken, (req, res) => {
  const users = db.prepare(`
    SELECT id, username, full_name, email, department, role
    FROM users
    WHERE is_active = 1 AND id != ?
    ORDER BY full_name ASC
  `).all(req.user.id);
  res.json({ employees: users });
});

module.exports = router;
