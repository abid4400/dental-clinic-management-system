const { ROLES } = require('../config/roles');

/**
 * Role-based access control for server-rendered routes.
 * Admins pass every check. Usage:
 *
 *   router.get('/', authorize(...PERMISSIONS.viewPatients), controller.list);
 */
function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.isAuthenticated || !req.isAuthenticated()) {
      req.flash('error_msg', 'Please log in to view that resource.');
      return res.redirect('/auth/login');
    }
    const role = req.user.role || ROLES.ADMIN; // legacy users default to admin
    if (role === ROLES.ADMIN || allowedRoles.includes(role)) {
      return next();
    }
    req.flash('error_msg', 'You do not have permission to access that page.');
    return res.redirect('/dashboard');
  };
}

/** Same check for JSON API routes: responds 401/403 instead of redirecting. */
function authorizeApi(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Unauthorized: please log in.' });
    }
    const role = req.user.role || ROLES.ADMIN;
    if (role === ROLES.ADMIN || allowedRoles.includes(role)) {
      return next();
    }
    return res.status(403).json({ success: false, message: 'Forbidden: insufficient role.' });
  };
}

module.exports = { authorize, authorizeApi };
