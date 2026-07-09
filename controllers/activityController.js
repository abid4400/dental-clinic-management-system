const ActivityLog = require('../models/ActivityLog');
const { parsePage, buildPagination } = require('../utils/pagination');

exports.list = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePage(req.query, 25);
    const filter = {};
    if (req.query.action) filter.action = { $regex: `^${req.query.action.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}` };
    if (req.query.from || req.query.to) {
      filter.createdAt = {};
      if (req.query.from) filter.createdAt.$gte = new Date(req.query.from);
      if (req.query.to) filter.createdAt.$lte = new Date(`${req.query.to}T23:59:59`);
    }

    const [logs, total] = await Promise.all([
      ActivityLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate('user', 'name username role'),
      ActivityLog.countDocuments(filter),
    ]);

    res.render('activity/index', {
      title: 'Activity Log',
      logs,
      filters: { action: req.query.action || '', from: req.query.from || '', to: req.query.to || '' },
      pagination: buildPagination(page, limit, total, req),
    });
  } catch (err) {
    next(err);
  }
};
