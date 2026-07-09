require('dotenv').config();
const express = require('express');
const path = require('path');
const expressLayouts = require('express-ejs-layouts');
const session = require('express-session');
const MongoStore = require('connect-mongo');
const passport = require('passport');
const flash = require('connect-flash');
const methodOverride = require('method-override');
const helmet = require('helmet');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const mongoSanitize = require('express-mongo-sanitize');

const connectDB = require('./config/db');
require('./config/passport')(passport);

const csrf = require('./middleware/csrf');
const errorHandler = require('./middleware/errorHandler');
const { PERMISSIONS, ROLE_LABELS, ROLES } = require('./config/roles');
const dates = require('./utils/dates');
const Setting = require('./models/Setting');
const notificationService = require('./services/notificationService');

const app = express();

// Database connection
connectDB();

if (process.env.NODE_ENV === 'production') {
  app.set('trust proxy', 1); // required for secure cookies behind a reverse proxy
}

// View engine setup
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(expressLayouts);
app.set('layout', 'layouts/layout');

// Security headers. Inline scripts/styles are allowed because views embed
// small page-specific scripts (charts, calendar) and Tailwind inlines a few
// data: URIs; all third-party JS is self-hosted under /vendor.
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        fontSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'self'"],
      },
    },
  })
);
app.use(compression());

// Static assets (before session middleware — no session needed to serve files)
app.use(express.static(path.join(__dirname, 'public')));
// Self-hosted third-party browser libraries (no CDN dependency)
app.use('/vendor/chartjs', express.static(path.join(__dirname, 'node_modules/chart.js/dist')));
app.use('/vendor/fullcalendar', express.static(path.join(__dirname, 'node_modules/fullcalendar')));
app.use('/vendor/sortablejs', express.static(path.join(__dirname, 'node_modules/sortablejs')));

// Body parsing (limits raised for base64-embedded document uploads)
app.use(express.urlencoded({ extended: true, limit: '15mb' }));
app.use(express.json({ limit: '15mb' }));
app.use(mongoSanitize());
app.use(methodOverride('_method'));

// Session (backed by MongoDB so it survives server restarts).
// `rolling` refreshes the cookie on activity => idle sessions time out.
app.use(
  session({
    secret: process.env.SESSION_SECRET || 'dev_secret_change_me',
    resave: false,
    saveUninitialized: false,
    rolling: true,
    store: MongoStore.create({ mongoUrl: process.env.MONGO_URI }),
    cookie: {
      maxAge: 1000 * 60 * 60 * 24, // 1 day; extended to 30d by "Remember me"
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
    },
  })
);

// Passport authentication
app.use(passport.initialize());
app.use(passport.session());

// Flash messages
app.use(flash());

// CSRF protection (session-backed synchronizer token)
app.use(csrf);

// Rate limiting: strict on auth endpoints, generous on the JSON API.
app.use(
  '/auth',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 100,
    standardHeaders: true,
    legacyHeaders: false,
    message: 'Too many attempts, please try again later.',
  })
);
app.use(
  '/api',
  rateLimit({ windowMs: 15 * 60 * 1000, limit: 600, standardHeaders: true, legacyHeaders: false })
);

// Clinic settings are read on every page render; cache for 60s.
let clinicCache = { value: null, at: 0 };
async function getClinic() {
  if (!clinicCache.value || Date.now() - clinicCache.at > 60_000) {
    try {
      clinicCache = { value: await Setting.get(), at: Date.now() };
    } catch (err) {
      // DB not ready yet — render with defaults rather than crash.
    }
  }
  return clinicCache.value;
}
app.set('refreshClinicCache', () => {
  clinicCache = { value: null, at: 0 };
});

// Global template variables available in every view
app.use(async (req, res, next) => {
  res.locals.currentUser = req.user || null;
  res.locals.currentPath = req.path;
  res.locals.success_msg = req.flash('success_msg');
  res.locals.error_msg = req.flash('error_msg');
  res.locals.info_msg = req.flash('info_msg');
  res.locals.error = req.flash('error');
  res.locals.roleLabels = ROLE_LABELS;
  res.locals.fmt = dates; // fmt.fmtDate(...), fmt.timeAgo(...) in views

  // Permission helper for views/sidebar: can('viewPatients')
  res.locals.can = (permission) => {
    if (!req.user) return false;
    const role = req.user.role || ROLES.ADMIN;
    if (role === ROLES.ADMIN) return true;
    return (PERMISSIONS[permission] || []).includes(role);
  };

  res.locals.clinic = await getClinic();
  res.locals.unreadNotifications = req.user ? await notificationService.unreadCount(req.user._id) : 0;
  next();
});

// Routes
app.use('/', require('./routes/landing'));
app.use('/auth', require('./routes/auth'));
app.use('/dashboard', require('./routes/dashboard'));
app.use('/patients', require('./routes/patients'));
app.use('/appointments', require('./routes/appointments'));
app.use('/tasks', require('./routes/tasks'));
app.use('/prescriptions', require('./routes/prescriptions'));
app.use('/inventory', require('./routes/inventory'));
app.use('/users', require('./routes/users'));
app.use('/reports', require('./routes/reports'));
app.use('/analytics', require('./routes/analytics'));
app.use('/notifications', require('./routes/notifications'));
app.use('/activity', require('./routes/activity'));
app.use('/settings', require('./routes/settings'));
app.use('/api', require('./routes/apiTopbar'));
app.use('/api', require('./routes/api'));

// 404 handler
app.use((req, res) => {
  res.status(404).render('404', { title: 'Not Found' });
});

// Centralized error handler (must be last)
app.use(errorHandler);

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
