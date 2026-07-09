const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Setting = require('../models/Setting');
const { fileToDataUri } = require('../utils/datauri');
const { logActivity } = require('../services/activityService');

// ---------- My profile ----------

exports.getProfile = (req, res) => {
  res.render('settings/profile', { title: 'My Profile', active: 'profile' });
};

exports.updateProfile = async (req, res, next) => {
  try {
    const { name, email, phone, specialization, bio } = req.body;
    const user = await User.findById(req.user._id);

    const newEmail = (email || '').trim().toLowerCase();
    if (newEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
      req.flash('error_msg', 'Please enter a valid email address.');
      return res.redirect('/settings/profile');
    }
    if (newEmail !== user.email) {
      user.email = newEmail;
      user.isVerified = !newEmail; // a new address must be re-verified
    }

    user.name = (name || '').trim();
    user.phone = (phone || '').trim();
    user.specialization = (specialization || '').trim();
    user.bio = (bio || '').trim();

    const avatar = fileToDataUri(req.file);
    if (avatar) user.avatar = avatar;
    if (req.body.removeAvatar === 'true' && !avatar) user.avatar = '';

    await user.save();
    logActivity(req, 'user.profile-updated', { entityType: 'User', entityId: user._id });
    req.flash('success_msg', 'Profile updated.');
    res.redirect('/settings/profile');
  } catch (err) {
    next(err);
  }
};

// ---------- Security ----------

exports.getSecurity = (req, res) => {
  res.render('settings/security', { title: 'Security', active: 'security' });
};

exports.changePassword = async (req, res, next) => {
  try {
    const { currentPassword, password, password2 } = req.body;
    const user = await User.findById(req.user._id);

    if (!(await bcrypt.compare(currentPassword || '', user.password))) {
      req.flash('error_msg', 'Your current password is incorrect.');
      return res.redirect('/settings/security');
    }
    if (!password || password.length < 8 || password !== password2) {
      req.flash('error_msg', 'New passwords must match and be at least 8 characters.');
      return res.redirect('/settings/security');
    }

    user.password = await bcrypt.hash(password, 12);
    await user.save();
    logActivity(req, 'user.password-changed', { entityType: 'User', entityId: user._id });
    req.flash('success_msg', 'Password changed successfully.');
    res.redirect('/settings/security');
  } catch (err) {
    next(err);
  }
};

// ---------- Preferences ----------

exports.getPreferences = (req, res) => {
  res.render('settings/preferences', { title: 'Preferences', active: 'preferences' });
};

exports.updatePreferences = async (req, res, next) => {
  try {
    const { theme, language, emailNotifications, inAppNotifications } = req.body;
    await User.findByIdAndUpdate(req.user._id, {
      'preferences.theme': ['light', 'dark', 'system'].includes(theme) ? theme : 'system',
      'preferences.language': (language || 'en').slice(0, 8),
      'preferences.emailNotifications': emailNotifications === 'on',
      'preferences.inAppNotifications': inAppNotifications === 'on',
    });
    req.flash('success_msg', 'Preferences saved.');
    res.redirect('/settings/preferences');
  } catch (err) {
    next(err);
  }
};

/** POST /settings/theme — JSON endpoint used by the topbar toggle. */
exports.updateTheme = async (req, res, next) => {
  try {
    const theme = ['light', 'dark', 'system'].includes(req.body.theme) ? req.body.theme : 'system';
    await User.findByIdAndUpdate(req.user._id, { 'preferences.theme': theme });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};

// ---------- Clinic (admin only) ----------

exports.getClinic = async (req, res, next) => {
  try {
    const settings = await Setting.get();
    res.render('settings/clinic', { title: 'Clinic Settings', active: 'clinic', settings });
  } catch (err) {
    next(err);
  }
};

exports.updateClinic = async (req, res, next) => {
  try {
    const settings = await Setting.get();
    const { clinicName, tagline, address, phone, email, website, currency } = req.body;

    if (!clinicName || !clinicName.trim()) {
      req.flash('error_msg', 'Clinic name is required.');
      return res.redirect('/settings/clinic');
    }
    settings.clinicName = clinicName.trim();
    settings.tagline = (tagline || '').trim();
    settings.address = (address || '').trim();
    settings.phone = (phone || '').trim();
    settings.email = (email || '').trim();
    settings.website = (website || '').trim();
    settings.currency = (currency || 'USD').trim().toUpperCase().slice(0, 5);

    const logo = fileToDataUri(req.file);
    if (logo) settings.logo = logo;
    if (req.body.removeLogo === 'true' && !logo) settings.logo = '';

    // Working hours arrive as workingHours[monday][open] etc.
    const wh = req.body.workingHours || {};
    settings.workingHours = settings.workingHours.map((d) => {
      const input = wh[d.day] || {};
      return {
        day: d.day,
        open: input.open || d.open,
        close: input.close || d.close,
        closed: input.closed === 'on',
      };
    });

    // Holidays arrive as parallel arrays holidayDate[] / holidayLabel[].
    const dsRaw = req.body.holidayDate || [];
    const lsRaw = req.body.holidayLabel || [];
    const ds = Array.isArray(dsRaw) ? dsRaw : [dsRaw];
    const ls = Array.isArray(lsRaw) ? lsRaw : [lsRaw];
    settings.holidays = ds
      .map((d, i) => ({ date: d ? new Date(d) : null, label: (ls[i] || 'Clinic Holiday').trim() }))
      .filter((h) => h.date && !isNaN(h.date));

    await settings.save();
    req.app.get('refreshClinicCache')();
    logActivity(req, 'settings.clinic-updated', { entityType: 'Setting', entityId: settings._id });
    req.flash('success_msg', 'Clinic settings saved.');
    res.redirect('/settings/clinic');
  } catch (err) {
    next(err);
  }
};
