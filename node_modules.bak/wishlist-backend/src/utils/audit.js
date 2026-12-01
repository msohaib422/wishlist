const AuditLog = require('../models/AuditLog');
const logger = require('./logger');

/** Record an administrative/sensitive action. Never throws. */
async function audit({ actor, action, targetType, targetId, metadata, ip }) {
  try {
    await AuditLog.create({ actor, action, targetType, targetId, metadata, ip });
  } catch (err) {
    logger.error(`Audit log failed for action=${action}: ${err.message}`);
  }
}

module.exports = { audit };
