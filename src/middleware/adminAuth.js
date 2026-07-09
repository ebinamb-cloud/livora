const User = require('../models/User');

/**
 * Check whether the current session belongs to an admin.
 */
const isAdminSessionActive = (req) => {
  if (!req.session) return false;

  if (req.session.adminLoggedIn) {
    return true;
  }

  return false;
};

/**
 * Detect AJAX / Fetch requests.
 */
const isAjaxRequest = (req) => {
  return (
    req.xhr ||
    req.headers['x-requested-with'] === 'XMLHttpRequest' ||
    (req.headers.accept &&
      req.headers.accept.includes('application/json'))
  );
};

/**
 * Admin Authentication Middleware
 */
exports.isAdminAuth = async (req, res, next) => {

  console.log("========== ADMIN AUTH ==========");
  console.log("URL:", req.originalUrl);
  console.log("Session ID:", req.sessionID);
  console.log("Session:", req.session);
  console.log("================================");

  if (!isAdminSessionActive(req)) {

    if (isAjaxRequest(req)) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized',
        redirectUrl: '/admin/login'
      });
    }

    return res.redirect('/admin/login');
  }

  try {

    const admin = await User.findById(req.session.adminId);

    if (!admin) {

      delete req.session.adminId;
      delete req.session.adminEmail;
      delete req.session.adminLoggedIn;

      return req.session.save(() => {

        if (isAjaxRequest(req)) {
          return res.status(401).json({
            success: false,
            message: 'Unauthorized',
            redirectUrl: '/admin/login'
          });
        }

        return res.redirect('/admin/login');

      });

    }

    if (admin.isBlocked) {

      delete req.session.adminId;
      delete req.session.adminEmail;
      delete req.session.adminLoggedIn;

      return req.session.save(() => {

        if (isAjaxRequest(req)) {
          return res.status(403).json({
            success: false,
            message: 'Admin account blocked.',
            redirectUrl: '/admin/login'
          });
        }

        return res.redirect('/admin/login');

      });

    }

    res.locals.admin = admin;

    next();

  } catch (err) {

    console.error("Admin Auth Error:", err);

    if (isAjaxRequest(req)) {
      return res.status(500).json({
        success: false,
        message: 'Internal Server Error'
      });
    }

    return res.redirect('/admin/login');
  }
};

/**
 * Prevent browser cache
 */
exports.nocache = (req, res, next) => {

  res.setHeader(
    'Cache-Control',
    'no-store, no-cache, must-revalidate, proxy-revalidate, private'
  );

  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Surrogate-Control', 'no-store');

  next();
};

/**
 * Admin Guest Middleware
 */
exports.isAdminGuest = (req, res, next) => {

  if (isAdminSessionActive(req)) {
    return res.redirect('/admin/dashboard');
  }

  next();
};

/**
 * Pass admin data to all admin views
 */
exports.passAdminToViews = async (req, res, next) => {

  res.locals.path = req.path;

  res.locals.admin = null;

  if (isAdminSessionActive(req)) {

    try {

      const admin = await User.findById(req.session.adminId);

      if (admin) {
        res.locals.admin = admin;
      }

    } catch (err) {
      console.error("passAdminToViews:", err);
    }
  }

  res.locals.success_msg = req.session?.success_msg || null;
  res.locals.error_msg = req.session?.error_msg || null;

  if (req.session) {
    delete req.session.success_msg;
    delete req.session.error_msg;
  }

  next();
};