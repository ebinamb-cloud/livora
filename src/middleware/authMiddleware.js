const User = require('../models/User');


const isAjaxRequest = (req) =>
  req.xhr ||
  req.headers['x-requested-with'] === 'XMLHttpRequest' ||
  (req.headers.accept && req.headers.accept.includes('application/json'));


exports.isAuth = (req, res, next) => {
  if (req.session && req.session.isLoggedIn) {
    return next();
  }

  if (req.originalUrl && !req.originalUrl.includes('/login') && !req.originalUrl.includes('/signup')) {
    if (req.session) {
      req.session.returnTo = req.originalUrl;
    }
  }

  if (isAjaxRequest(req)) {
    return res.status(401).json({ success: false, message: 'Unauthorized', redirectUrl: '/login' });
  }

  if (req.session) {
    req.session.error_msg = 'Please login to continue.';
  }
  res.redirect('/login');
};

exports.isAuthenticated = exports.isAuth;


exports.nocache = (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Surrogate-Control', 'no-store');
  next();
};


exports.isGuest = (req, res, next) => {
  if (req.session && req.session.isLoggedIn) {
    return res.redirect('/home');
  }
  next();
};


exports.isNotBlocked = async (req, res, next) => {
  next();
};

//
exports.passUserToViews = async (req, res, next) => {
  
  if (req.originalUrl.startsWith('/admin')) {
    return next();
  }

  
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