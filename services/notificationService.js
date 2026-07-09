const Notification = require('../models/Notification');
const User = require('../models/User');

/**
 * In-app notification center. Failures are logged, never thrown — a broken
 * notification must not abort the business action that triggered it.
 */

/** Notify a single user. */
async function notifyUser(userId, { type = 'system', title, message = '', link = '' }) {
  if (!userId || !title) return null;
  try {
    return await Notification.create({ user: userId, type, title, message, link });
  } catch (err) {
    console.error('[notify] failed:', err.message);
    return null;
  }
}

/** Notify several users at once (deduplicated). */
async function notifyUsers(userIds, payload) {
  const unique = [...new Set(userIds.filter(Boolean).map(String))];
  return Promise.all(unique.map((id) => notifyUser(id, payload)));
}

/** Notify every active user holding one of the given roles. */
async function notifyRole(roles, payload) {
  try {
    const users = await User.find({
      role: { $in: Array.isArray(roles) ? roles : [roles] },
      isActive: { $ne: false },
    }).select('_id');
    return notifyUsers(users.map((u) => u._id), payload);
  } catch (err) {
    console.error('[notify] role lookup failed:', err.message);
    return [];
  }
}

async function unreadCount(userId) {
  try {
    return await Notification.countDocuments({ user: userId, isRead: false });
  } catch (err) {
    return 0;
  }
}

module.exports = { notifyUser, notifyUsers, notifyRole, unreadCount };
