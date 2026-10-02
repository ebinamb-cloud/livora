import User from '../../models/User.js';

const isAjaxRequest = (req) =>
  Boolean(
    req.xhr ||
    req.headers['x-requested-with'] === 'XMLHttpRequest' ||
    (req.headers.accept && req.headers.accept.includes('application/json'))
  );

const isAdminSessionActive = (req) => {
  if (!req.session) return false;
  if (req.session.adminLoggedIn) {
    return true;
  }
  return false;
};

export const isAdminAuth = async (req, res, next) => {
  if (!isAdminSessionActive(req)) {
    if (isAjaxRequest(req)) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized',
        redirectUrl: '/admin/login',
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
            redirectUrl: '/admin/login',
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
            redirectUrl: '/admin/login',
          });
        }
        return res.redirect('/admin/login');
      });
    }

    res.locals.admin = admin;
    next();
  } catch (err) {
    console.error('Admin Auth Error:', err);
    if (isAjaxRequest(req)) {
      return res.status(500).json({
        success: false,
        message: 'Internal Server Error',
      });
    }
    return res.redirect('/admin/login');
  }
};

export const isAdminGuest = (req, res, next) => {
  if (isAdminSessionActive(req)) {
    return res.redirect('/admin/dashboard');
  }
  next();
};

export const passAdminToViews = async (req, res, next) => {
  res.locals.path = req.originalUrl.split('?')[0];
  res.locals.admin = null;

  if (isAdminSessionActive(req)) {
    try {
      const admin = await User.findById(req.session.adminId);
      if (admin) {
        res.locals.admin = admin;
      }
    } catch (err) {
      console.error('passAdminToViews:', err);
    }
  }

  res.locals.success_msg = req.session?.success_msg || null;
  res.locals.error_msg = req.session?.error_msg || null;
  res.locals.validationErrors = req.session?.validationErrors || [];
  res.locals.oldInput = req.session?.oldInput || {};

  if (req.session) {
    delete req.session.success_msg;
    delete req.session.error_msg;
    delete req.session.validationErrors;
    delete req.session.oldInput;
  }

  next();
};
