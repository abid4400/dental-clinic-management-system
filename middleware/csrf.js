const crypto = require('crypto');

/**
 * Session-backed CSRF protection (synchronizer token pattern).
 *
 * A per-session token is exposed to views as `csrfToken`; every mutating
 * request must echo it back either as a `_csrf` form field or an
 * `x-csrf-token` header (used by fetch() calls).
 *
 * Implemented in-house because the historical `csurf` package is deprecated;
 * this is the same pattern in ~40 lines with no dependency risk.
 */
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

module.exports = function csrf(req, res, next) {
  if (!req.session) return next(new Error('CSRF middleware requires sessions'));

  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(24).toString('hex');
  }
  res.locals.csrfToken = req.session.csrfToken;

  if (SAFE_METHODS.has(req.method)) return next();

  // Bearer-token API calls carry no cookies, so CSRF does not apply to them;
  // the JWT itself is the credential and browsers never attach it implicitly.
  if (req.originalUrl.startsWith('/api/') && (req.get('authorization') || '').startsWith('Bearer ')) {
    return next();
  }
  // The JWT issuance endpoint authenticates with explicit credentials in the
  // body (no ambient cookie credential), so CSRF does not apply either.
  if (req.path === '/auth/token') {
    return next();
  }

  const sent = (req.body && req.body._csrf) || req.get('x-csrf-token');
  const expected = req.session.csrfToken;
  const valid =
    typeof sent === 'string' &&
    sent.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(sent), Buffer.from(expected));

  if (valid) {
    if (req.body) delete req.body._csrf; // keep it out of model payloads
    return next();
  }

  if (req.originalUrl.startsWith('/api/')) {
    return res.status(403).json({ success: false, message: 'Invalid CSRF token.' });
  }
  if (typeof req.flash === 'function') {
    req.flash('error_msg', 'Your session expired or the form was invalid. Please try again.');
  }
  return res.redirect(req.get('Referer') || '/');
};
