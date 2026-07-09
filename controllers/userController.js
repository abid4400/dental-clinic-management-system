const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { ALL_ROLES, ROLE_LABELS } = require('../config/roles');
const { parsePage, buildPagination } = require('../utils/pagination');
const { logActivity } = require('../services/activityService');

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

exports.list = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePage(req.query, 15);
    const filter = {};
    if (ALL_ROLES.includes(req.query.role)) filter.role = req.query.role;
    if (req.query.active === '0') filter.isActive = false;
    const q = (req.query.q || '').trim();
    if (q) {
      const rx = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ name: rx }, { username: rx }, { email: rx }, { specialization: rx }];
    }

    const [users, total] = await Promise.all([
      User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      User.countDocuments(filter),
    ]);

    res.render('users/index', {
      title: 'Users',
      users,
      roles: ALL_ROLES,
      filters: { q, role: req.query.role || '', active: req.query.active || '' },
      pagination: buildPagination(page, limit, total, req),
    });
  } catch (err) {
    next(err);
  }
};

exports.renderNew = (req, res) => {
  res.render('users/form', { title: 'Add Staff Member', staff: null, roles: ALL_ROLES, roleLabels: ROLE_LABELS });
};

exports.create = async (req, res, next) => {
  try {
    const { name, email, username, password, role, specialization, phone } = req.body;

    if (!username || !password || password.length < 8) {
      req.flash('error_msg', 'Username and a password of at least 8 characters are required.');
      return res.redirect('/users/new');
    }
    const existing = await User.findOne({ username: username.trim().toLowerCase() });
    if (existing) {
      req.flash('error_msg', 'That username is already taken.');
      return res.redirect('/users/new');
    }

    const user = await User.create({
      username: username.trim().toLowerCase(),
      password: await bcrypt.hash(password, 12),
      name: (name || '').trim(),
      email: (email || '').trim().toLowerCase(),
      phone: (phone || '').trim(),
      specialization: (specialization || '').trim(),
      role: ALL_ROLES.includes(role) ? role : 'assistant',
      isVerified: true, // admin-created accounts skip email verification
    });

    logActivity(req, 'user.created', {
      entityType: 'User',
      entityId: user._id,
      description: `Added ${ROLE_LABELS[user.role]} "${user.displayName}"`,
    });
    req.flash('success_msg', `${ROLE_LABELS[user.role]} account created for ${user.displayName}.`);
    res.redirect('/users');
  } catch (err) {
    next(err);
  }
};

exports.renderEdit = async (req, res, next) => {
  try {
    const staff = await User.findById(req.params.id);
    if (!staff) {
      req.flash('error_msg', 'User not found.');
      return res.redirect('/users');
    }
    res.render('users/form', { title: `Edit ${staff.displayName}`, staff, roles: ALL_ROLES, roleLabels: ROLE_LABELS });
  } catch (err) {
    next(err);
  }
};

exports.update = async (req, res, next) => {
  try {
    const staff = await User.findById(req.params.id);
    if (!staff) {
      req.flash('error_msg', 'User not found.');
      return res.redirect('/users');
    }

    const isSelf = String(staff._id) === String(req.user._id);
    const { name, email, phone, specialization, role, password } = req.body;

    staff.name = (name || '').trim();
    staff.email = (email || '').trim().toLowerCase();
    staff.phone = (phone || '').trim();
    staff.specialization = (specialization || '').trim();

    // An admin cannot demote themselves — prevents locking everyone out.
    if (ALL_ROLES.includes(role) && !isSelf) staff.role = role;

    if (password) {
      if (password.length < 8) {
        req.flash('error_msg', 'New password must be at least 8 characters.');
        return res.redirect(`/users/${staff._id}/edit`);
      }
      staff.password = await bcrypt.hash(password, 12);
    }

    await staff.save();
    logActivity(req, 'user.updated', { entityType: 'User', entityId: staff._id, description: `Updated account "${staff.displayName}"` });
    req.flash('success_msg', 'User updated.');
    res.redirect('/users');
  } catch (err) {
    next(err);
  }
};

exports.toggleActive = async (req, res, next) => {
  try {
    const staff = await User.findById(req.params.id);
    if (!staff) {
      req.flash('error_msg', 'User not found.');
      return res.redirect('/users');
    }
    if (String(staff._id) === String(req.user._id)) {
      req.flash('error_msg', 'You cannot deactivate your own account.');
      return res.redirect('/users');
    }

    staff.isActive = staff.isActive === false;
    await staff.save();
    logActivity(req, staff.isActive ? 'user.activated' : 'user.deactivated', {
      entityType: 'User',
      entityId: staff._id,
      description: `${staff.isActive ? 'Activated' : 'Deactivated'} "${staff.displayName}"`,
    });
    req.flash('success_msg', `Account ${staff.isActive ? 'activated' : 'deactivated'}.`);
    res.redirect('/users');
  } catch (err) {
    next(err);
  }
};
