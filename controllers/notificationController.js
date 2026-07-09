const Notification = require('../models/Notification');
const { parsePage, buildPagination } = require('../utils/pagination');
const { timeAgo } = require('../utils/dates');

exports.list = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePage(req.query, 20);
    const filter = { user: req.user._id };
    if (req.query.unread === '1') filter.isRead = false;

    const [notifications, total] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      Notification.countDocuments(filter),
    ]);

    res.render('notifications/index', {
      title: 'Notifications',
      notifications,
      unreadOnly: req.query.unread === '1',
      pagination: buildPagination(page, limit, total, req),
    });
  } catch (err) {
    next(err);
  }
};

exports.markRead = async (req, res, next) => {
  try {
    await Notification.updateOne(
      { _id: req.params.id, user: req.user._id },
      { isRead: true, readAt: new Date() }
    );
    res.redirect(req.get('Referer') || '/notifications');
  } catch (err) {
    next(err);
  }
};

exports.markAllRead = async (req, res, next) => {
  try {
    await Notification.updateMany(
      { user: req.user._id, isRead: false },
      { isRead: true, readAt: new Date() }
    );
    req.flash('success_msg', 'All notifications marked as read.');
    res.redirect('/notifications');
  } catch (err) {
    next(err);
  }
};

exports.remove = async (req, res, next) => {
  try {
    await Notification.deleteOne({ _id: req.params.id, user: req.user._id });
    res.redirect(req.get('Referer') || '/notifications');
  } catch (err) {
    next(err);
  }
};

/** GET /api/notifications — topbar dropdown (JSON). */
exports.apiList = async (req, res, next) => {
  try {
    const limit = Math.min(20, parseInt(req.query.limit, 10) || 7);
    const notifications = await Notification.find({ user: req.user._id })
      .sort({ isRead: 1, createdAt: -1 })
      .limit(limit)
      .lean();
    res.json({
      success: true,
      data: notifications.map((n) => ({
        id: n._id,
        title: n.title,
        message: n.message,
        link: n.link,
        isRead: n.isRead,
        timeAgo: timeAgo(n.createdAt),
      })),
    });
  } catch (err) {
    next(err);
  }
};
