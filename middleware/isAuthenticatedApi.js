const jwt = require('jsonwebtoken');
const User = require('../models/User');

/**
 * API authentication: accepts either the browser session (Passport) or a
 * `Bearer <jwt>` token issued by POST /api/auth/login, so the JSON API works
 * for both the app's own fetch() calls and external integrations.
 */
module.exports = async function isAuthenticatedApi(req, res, next) {
  if (req.isAuthenticated && req.isAuthenticated()) {
    return next();
  }

  const header = req.get('authorization') || '';
  if (header.startsWith('Bearer ')) {
    try {
      const payload = jwt.verify(header.slice(7), process.env.JWT_SECRET || process.env.SESSION_SECRET);
      const user = await User.findById(payload.sub);
      if (user && user.isActive !== false) {
        req.user = user;
        req.isJwt = true; // JWT requests are CSRF-exempt (no cookies involved)
        return next();
      }
    } catch (err) {
      // fall through to 401
    }
  }

  res.status(401).json({ success: false, message: 'Unauthorized: please log in.' });
};
