const ActivityLog = require('../models/ActivityLog');

/**
 * Audit trail. Fire-and-forget by design: logging must never break or slow
 * down the action being logged.
 *
 *   logActivity(req, 'task.created', { entityType: 'Task', entityId: task._id,
 *     description: `Created task "${task.title}"` });
 */
function logActivity(req, action, { entityType = '', entityId = null, description = '' } = {}) {
  ActivityLog.create({
    user: req.user ? req.user._id : null,
    action,
    entityType,
    entityId,
    description,
    ip: req.ip || '',
  }).catch((err) => console.error('[activity] log failed:', err.message));
}

module.exports = { logActivity };
