const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const passport = require('passport');
const User = require('../models/User');
const { ROLES } = require('../config/roles');
const { sendMail } = require('../services/emailService');
const { logActivity } = require('../services/activityService');

const AUTH_LAYOUT = 'layouts/auth';
const REMEMBER_ME_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

function appUrl(req, path) {
  const base = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
  return `${base}${path}`;
}

function issueToken(prefix = '') {
  const token = crypto.randomBytes(32).toString('hex');
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  return { token: prefix + token, hash };
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function sendVerificationEmail(req, user) {
  const { token, hash } = issueToken();
  user.emailVerifyToken = hash;
  user.emailVerifyExpires = new Date(Date.now() + 1000 * 60 * 60 * 24); // 24h
  await user.save();
  const link = appUrl(req, `/auth/verify/${token}`);
  return sendMail({
    to: user.email,
    subject: 'Verify your email address',
    title: 'Verify your email',
    html: `<p>Hi ${user.displayName},</p>
           <p>Please confirm your email address for your clinic account by clicking the button below. This link expires in 24 hours.</p>
           <p style="margin:20px 0"><a href="${link}" style="background:#0d9488;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">Verify Email</a></p>
           <p style="color:#64748b;font-size:13px">Or open this link: ${link}</p>`,
    text: `Verify your email: ${link}`,
    clinicName: req.app.get('clinicName'),
  });
}

// ---------- Pages ----------

exports.getLogin = (req, res) => {
  if (req.isAuthenticated && req.isAuthenticated()) return res.redirect('/dashboard');
  res.render('auth/login', { title: 'Sign In', layout: AUTH_LAYOUT });
};

exports.getRegister = (req, res) => {
  if (req.isAuthenticated && req.isAuthenticated()) return res.redirect('/dashboard');
  res.render('auth/register', { title: 'Create Account', layout: AUTH_LAYOUT });
};

exports.getForgot = (req, res) => {
  res.render('auth/forgot', { title: 'Forgot Password', layout: AUTH_LAYOUT });
};

exports.getReset = async (req, res) => {
  const user = await User.findOne({
    resetPasswordToken: hashToken(req.params.token),
    resetPasswordExpires: { $gt: new Date() },
  });
  if (!user) {
    req.flash('error_msg', 'That password reset link is invalid or has expired.');
    return res.redirect('/auth/forgot');
  }
  res.render('auth/reset', { title: 'Reset Password', layout: AUTH_LAYOUT, token: req.params.token });
};

// ---------- Actions ----------

exports.postRegister = async (req, res, next) => {
  try {
    const { name, email, username, password, password2 } = req.body;
    const errors = [];
    const formData = { name, email, username };

    if (!username || !password || !password2) errors.push('Please fill in all required fields.');
    if (password !== password2) errors.push('Passwords do not match.');
    if (password && password.length < 8) errors.push('Password must be at least 8 characters.');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('Please enter a valid email address.');

    if (errors.length > 0) {
      return res.render('auth/register', { title: 'Create Account', layout: AUTH_LAYOUT, errors, ...formData });
    }

    const existingUser = await User.findOne({ username: username.trim().toLowerCase() });
    if (existingUser) {
      return res.render('auth/register', {
        title: 'Create Account',
        layout: AUTH_LAYOUT,
        errors: ['That username is already taken.'],
        ...formData,
      });
    }

    // The very first account becomes the administrator; everyone after that
    // starts as a receptionist until an admin assigns their real role.
    const isFirstUser = (await User.estimatedDocumentCount()) === 0;

    const user = await User.create({
      username: username.trim().toLowerCase(),
      password: await bcrypt.hash(password, 12),
      name: (name || '').trim(),
      email: (email || '').trim().toLowerCase(),
      role: isFirstUser ? ROLES.ADMIN : ROLES.RECEPTIONIST,
      isVerified: !email, // accounts without an email skip verification
    });

    logActivity(req, 'user.registered', {
      entityType: 'User',
      entityId: user._id,
      description: `New account "${user.username}" registered`,
    });

    if (user.email) {
      await sendVerificationEmail(req, user);
      req.flash('success_msg', 'Registration successful. Check your email to verify your address, then log in.');
    } else {
      req.flash('success_msg', 'Registration successful. Please log in.');
    }
    res.redirect('/auth/login');
  } catch (err) {
    next(err);
  }
};

exports.postLogin = (req, res, next) => {
  passport.authenticate('local', (err, user, info) => {
    if (err) return next(err);
    if (!user) {
      req.flash('error', (info && info.message) || 'Invalid credentials.');
      return res.redirect('/auth/login');
    }
    if (user.isActive === false) {
      req.flash('error', 'This account has been deactivated. Contact an administrator.');
      return res.redirect('/auth/login');
    }
    req.logIn(user, async (loginErr) => {
      if (loginErr) return next(loginErr);

      // "Remember me": persist the session for 30 days; otherwise it ends
      // when the browser closes.
      if (req.body.remember) {
        req.session.cookie.maxAge = REMEMBER_ME_MS;
      } else {
        req.session.cookie.expires = false;
      }

      User.updateOne({ _id: user._id }, { lastLoginAt: new Date() }).catch(() => {});
      logActivity(req, 'user.login', {
        entityType: 'User',
        entityId: user._id,
        description: `${user.displayName} logged in`,
      });

      const target = req.session.returnTo || '/dashboard';
      delete req.session.returnTo;
      res.redirect(target);
    });
  })(req, res, next);
};

exports.logout = (req, res, next) => {
  const user = req.user;
  req.logout((err) => {
    if (err) return next(err);
    if (user) {
      logActivity(req, 'user.logout', { entityType: 'User', entityId: user._id, description: `${user.displayName} logged out` });
    }
    req.flash('success_msg', 'You have been logged out.');
    res.redirect('/auth/login');
  });
};

exports.postForgot = async (req, res, next) => {
  try {
    const email = (req.body.email || '').trim().toLowerCase();
    const user = email ? await User.findOne({ email }) : null;

    if (user) {
      const { token, hash } = issueToken();
      user.resetPasswordToken = hash;
      user.resetPasswordExpires = new Date(Date.now() + 1000 * 60 * 60); // 1h
      await user.save();

      const link = appUrl(req, `/auth/reset/${token}`);
      await sendMail({
        to: user.email,
        subject: 'Reset your password',
        title: 'Password reset requested',
        html: `<p>Hi ${user.displayName},</p>
               <p>We received a request to reset your password. This link expires in 1 hour.</p>
               <p style="margin:20px 0"><a href="${link}" style="background:#0d9488;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">Reset Password</a></p>
               <p style="color:#64748b;font-size:13px">If you didn't request this, you can safely ignore this email.</p>`,
        text: `Reset your password: ${link}`,
      });
      logActivity(req, 'user.password-reset-requested', { entityType: 'User', entityId: user._id });
    }

    // Same response whether or not the email exists (no account enumeration).
    req.flash('success_msg', 'If that email is registered, a reset link has been sent.');
    res.redirect('/auth/login');
  } catch (err) {
    next(err);
  }
};

exports.postReset = async (req, res, next) => {
  try {
    const user = await User.findOne({
      resetPasswordToken: hashToken(req.params.token),
      resetPasswordExpires: { $gt: new Date() },
    });
    if (!user) {
      req.flash('error_msg', 'That password reset link is invalid or has expired.');
      return res.redirect('/auth/forgot');
    }

    const { password, password2 } = req.body;
    if (!password || password.length < 8 || password !== password2) {
      req.flash('error_msg', 'Passwords must match and be at least 8 characters.');
      return res.redirect(`/auth/reset/${req.params.token}`);
    }

    user.password = await bcrypt.hash(password, 12);
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;
    await user.save();

    logActivity(req, 'user.password-reset', { entityType: 'User', entityId: user._id });
    req.flash('success_msg', 'Password updated. You can now log in.');
    res.redirect('/auth/login');
  } catch (err) {
    next(err);
  }
};

exports.verifyEmail = async (req, res, next) => {
  try {
    const user = await User.findOne({
      emailVerifyToken: hashToken(req.params.token),
      emailVerifyExpires: { $gt: new Date() },
    });
    if (!user) {
      req.flash('error_msg', 'That verification link is invalid or has expired.');
      return res.redirect('/auth/login');
    }
    user.isVerified = true;
    user.emailVerifyToken = undefined;
    user.emailVerifyExpires = undefined;
    await user.save();

    req.flash('success_msg', 'Email verified — welcome aboard!');
    res.redirect(req.isAuthenticated && req.isAuthenticated() ? '/dashboard' : '/auth/login');
  } catch (err) {
    next(err);
  }
};

exports.resendVerification = async (req, res, next) => {
  try {
    if (!req.user || req.user.isVerified || !req.user.email) return res.redirect('/dashboard');
    await sendVerificationEmail(req, req.user);
    req.flash('success_msg', 'Verification email sent — check your inbox.');
    res.redirect('/dashboard');
  } catch (err) {
    next(err);
  }
};

/**
 * POST /auth/token — issue a JWT for API clients.
 * Body: { username, password }. Response: { success, token, expiresIn }.
 */
exports.postToken = async (req, res, next) => {
  try {
    const { username, password } = req.body;
    const user = await User.findOne({ username: (username || '').trim().toLowerCase() });
    if (!user || !(await bcrypt.compare(password || '', user.password))) {
      return res.status(401).json({ success: false, message: 'Invalid credentials.' });
    }
    if (user.isActive === false) {
      return res.status(403).json({ success: false, message: 'Account deactivated.' });
    }
    const expiresIn = 60 * 60 * 12; // 12h
    const token = jwt.sign({ sub: user._id.toString(), role: user.role }, process.env.JWT_SECRET || process.env.SESSION_SECRET, { expiresIn });
    res.json({ success: true, token, expiresIn });
  } catch (err) {
    next(err);
  }
};
