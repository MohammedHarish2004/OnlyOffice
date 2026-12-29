const db = require('../db/database');

function logActivity({ userId, action, targetType = null, targetId = null, targetName = null, details = null, ipAddress = null }) {
  try {
    db.prepare(`
      INSERT INTO activity_logs (user_id, action, target_type, target_id, target_name, details, ip_address)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(userId || null, action, targetType, targetId, targetName, details, ipAddress);
  } catch (err) {
    console.error('Failed to log activity:', err.message);
  }
}

module.exports = { logActivity };
