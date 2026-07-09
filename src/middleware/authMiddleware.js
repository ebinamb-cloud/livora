const User = require('../models/User');

/**
 * Helper — returns true when the request expects a JSON response.
 */
const isAjaxRequest = (req) =>
  req.xhr ||
  req.headers['x-requested-with'] === 'XMLHttpRequest' ||
  (req.headers.accept && req.headers.accept.includes('application/json'));

// ── isAuth / isAuthenticated ─────────────────────────────────────────────────
// Protects user-only routes. Rejects unauthenticated requests.
exports.isAuth = (req, res, next) => {
  if (req.session && req.session.isLoggedIn) {
    return next();
  }
  if (isAjaxRequest(req)) {
    return res.status(401).json({ success: false, message: 'Unauthorized', redirectUrl: '/login' });
  }
  res.redirect('/login');
};

// Alias — use isAuthenticated in routes for semantic clarity
exports.isAuthenticated = exports.isAuth;

// ── nocache ──────────────────────────────────────────────────────────────────
// Prevents browser from caching pages (back-button protection).
exports.nocache = (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Surrogate-Control', 'no-store');
  next();
};

// ── isGuest ──────────────────────────────────────────────────────────────────
// Redirects already-authenticated users away from login/signup/guest pages.
exports.isGuest = (req, res, next) => {
  if (req.session && req.session.isLoggedIn) {
    return res.redirect('/home');
  }
  next();
};

// ── isNotBlocked ─────────────────────────────────────────────────────────────
// Deprecated — block detection is handled globally by passUserToViews.
// Kept as a no-op so existing route definitions don't break.
exports.isNotBlocked = async (req, res, next) => {
  next();
};

// ── passUserToViews ──────────────────────────────────────────────────────────
// Global middleware (registered in app.js) that:
//   1. Skips all /admin routes entirely — admin session is managed by adminAuth.js.
//   2. For user sessions: checks if the user has been blocked and, if so,
//      clears only the user-specific session keys and redirects to /login.
//   3. Populates res.locals.user for use in EJS templates.
//   4. Transfers and clears flash messages.
//
// SESSION ISOLATION GUARANTEE:
//   This middleware will NEVER touch an admin session.  The guard at the top
//   (`req.session.adminLoggedIn`) ensures that if the current session was
//   created by the admin login flow, we pass through without any modification.
exports.passUserToViews = async (req, res, next) => {
  // ── Guard 1: skip all admin routes ──────────────────────────────────────
  if (req.originalUrl.startsWith('/admin')) {
    return next();
  }

  // ── Guard 2: skip admin sessions that somehow reach user routes ──────────
  // This is an extra safety net — if a session has adminLoggedIn=true we must
  // never modify or inspect it here; adminAuth.js owns that session.
  if (req.session && req.session.adminLoggedIn) {
    res.locals.path = req.path;
    res.locals.user = null;
    res.locals.success_msg = null;
    res.locals.error_msg   = null;
    return next();
  }

  res.locals.path = req.path;

  if (req.session && req.session.isLoggedIn) {
    try {
      const user = await User.findById(req.session.userId);

      // ── User has been blocked by admin ───────────────────────────────────
      // Clear only the user-specific session keys; do NOT destroy the session
      // (it might share storage with nothing else, but we save cleanly).
      if (user && user.isBlocked) {
        delete req.session.userId;
        delete req.session.userEmail;
        delete req.session.isLoggedIn;

        if (isAjaxRequest(req)) {
          return res.status(403).json({
            success: false,
            message: 'Your account has been blocked by the administrator.',
            redirectUrl: '/login?blocked=true'
          });
        }

        return req.session.save((err) => {
          if (err) console.error('Session save error (user blocked):', err);
          res.redirect('/login?blocked=true');
        });
      }

      res.locals.user = user || null;

    } catch (err) {
      console.error('Error in passUserToViews:', err);
      res.locals.user = null;
    }
  } else {
    res.locals.user = null;
  }

  res.locals.success_msg = req.session
    ? req.session.success_msg || null
    : null;

  res.locals.error_msg = req.session
    ? req.session.error_msg || null
    : null;

  if (req.session) {
    delete req.session.success_msg;
    delete req.session.error_msg;
  }

  next();
};