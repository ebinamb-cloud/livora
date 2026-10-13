import User from '../../models/User.js';
import Cart from '../../models/Cart.js';
import Wishlist from '../../models/Wishlist.js';

const isAjaxRequest = (req) =>
  Boolean(
    req.xhr ||
    req.headers['x-requested-with'] === 'XMLHttpRequest' ||
    (req.headers.accept && req.headers.accept.includes('application/json'))
  );

// ─── isAuthenticated (isAuth) ─────────────────────────────────────────────────
// Verifies user session, loads user from DB, and blocks if account is blocked.
// Sets req.user for downstream handlers.

export const isAuth = async (req, res, next) => {
  if (req.session && req.session.isLoggedIn && req.session.userId) {
    try {
      const user = await User.findById(req.session.userId);

      if (user && !user.isBlocked) {
        req.user = user;
        return next();
      }

      if (user && user.isBlocked) {
        delete req.session.userId;
        delete req.session.userEmail;
        delete req.session.isLoggedIn;
        delete req.session.passport;

        return req.session.save(() => {
          if (isAjaxRequest(req)) {
            return res.status(403).json({
              success: false,
              message: 'Your account has been blocked by the administrator.',
              redirectUrl: '/login?blocked=true',
            });
          }
          return res.redirect('/login?blocked=true');
        });
      }

      // User not found in DB — clear session
      delete req.session.userId;
      delete req.session.userEmail;
      delete req.session.isLoggedIn;
      delete req.session.passport;
      await new Promise((resolve) => req.session.save(resolve));
    } catch (err) {
      console.error('Error in isAuth:', err);
    }
  }

  // Not authenticated — save intended destination for post-login redirect
  let targetUrl = req.originalUrl;
  if (req.method !== 'GET' || isAjaxRequest(req)) {
    const referer = req.get('referer') || req.get('referrer');
    if (referer) {
      try {
        const parsed = new URL(referer);
        targetUrl = parsed.pathname + parsed.search;
      } catch (e) {
        // Fallback to originalUrl
      }
    }
  }

  if (
    targetUrl &&
    !targetUrl.includes('/login') &&
    !targetUrl.includes('/signup') &&
    !targetUrl.includes('/auth') &&
    !targetUrl.includes('/logout')
  ) {
    if (req.session) {
      req.session.returnTo = targetUrl;
    }
  }

  if (isAjaxRequest(req)) {
    if (req.session) {
      return req.session.save(() => {
        res.status(401).json({ success: false, message: 'Unauthorized', redirectUrl: '/login' });
      });
    }
    return res.status(401).json({ success: false, message: 'Unauthorized', redirectUrl: '/login' });
  }

  if (req.session) {
    req.session.error_msg = 'Please login to continue.';
    return req.session.save(() => {
      res.redirect('/login');
    });
  }
  return res.redirect('/login');
};

export const isAuthenticated = isAuth;

// ─── isGuest ──────────────────────────────────────────────────────────────────
// Blocks already-authenticated users from accessing guest-only pages (login, signup …)

export const isGuest = (req, res, next) => {
  if (req.session && req.session.isLoggedIn && req.session.userId) {
    return res.redirect('/');
  }
  next();
};

// ─── isNotBlocked ─────────────────────────────────────────────────────────────
export const isNotBlocked = async (req, res, next) => {
  next();
};

// ─── passUserToViews ─────────────────────────────────────────────────────────
// Runs on every user-facing request.
// Loads the full user document from the session into res.locals.user.
// Also passes flash messages from session.

export const passUserToViews = async (req, res, next) => {
  // Admin routes are handled by adminAuth middleware — skip here

  if (req.originalUrl.startsWith('/admin')) {
    return next();
  }

  res.locals.path = req.originalUrl.split('?')[0];

  if (req.session && req.session.isLoggedIn && req.session.userId) {
    try {
      const user = await User.findById(req.session.userId);

      if (user && user.isBlocked) {
        delete req.session.userId;
        delete req.session.userEmail;
        delete req.session.isLoggedIn;
        delete req.session.passport;

        return req.session.save(() => {
          if (isAjaxRequest(req)) {
            return res.status(403).json({
              success: false,
              message: 'Your account has been blocked by the administrator.',
              redirectUrl: '/login?blocked=true',
            });
          }
          return res.redirect('/login?blocked=true');
        });
      }

      res.locals.user = user || null;
      if (user) {
        const cart = await Cart.findOne({ user: user._id });
        // res.locals.cartCount = cart && cart.items ? cart.items.reduce((sum, i) => sum + (i.quantity || 1), 0) : 0;

        res.locals.cartCount = cart && cart.items ? cart.items.length : 0;

        const wishlist = await Wishlist.findOne({ user: user._id })
          .populate('items.product', '_id isDeleted isListed')
          .populate('products', '_id isDeleted isListed');

        if (wishlist) {
          const validItems = (wishlist.items || []).filter(
            (item) =>
              item &&
              item.product &&
              typeof item.product === 'object' &&
              item.product._id &&
              !item.product.isDeleted &&
              item.product.isListed !== false
          );

          if (validItems.length > 0) {
            res.locals.wishlistCount = validItems.length;
          } else if (Array.isArray(wishlist.items) && wishlist.items.length > 0) {
            res.locals.wishlistCount = 0;
          } else if (Array.isArray(wishlist.products) && (!wishlist.items || wishlist.items.length === 0)) {
            const validProducts = wishlist.products.filter(
              (p) => p && typeof p === 'object' && p._id && !p.isDeleted && p.isListed !== false
            );
            const uniqueIds = new Set(validProducts.map((p) => p._id.toString()));
            res.locals.wishlistCount = uniqueIds.size;
          } else {
            res.locals.wishlistCount = 0;
          }
        } else {
          res.locals.wishlistCount = 0;
        }
      } else {
        res.locals.cartCount = 0;
        res.locals.wishlistCount = 0;
      }
    } catch (err) {
      console.error('Error in passUserToViews:', err);
      res.locals.user = null;
      res.locals.cartCount = 0;
      res.locals.wishlistCount = 0;
    }
  } else {
    res.locals.user = null;
    res.locals.cartCount = 0;
    res.locals.wishlistCount = 0;
  }

  //   // Flash messages still live in session (temp state, not auth identity)
  //   res.locals.success_msg = req.session ? req.session.success_msg || null : null;
  //   res.locals.error_msg   = req.session ? req.session.error_msg   || null : null;

  //   if (req.session) {
  //     delete req.session.success_msg;
  //     delete req.session.error_msg;
  //   }

  //   next();
  // };

  res.locals.success_msg = req.session?.success_msg || null;
  res.locals.error_msg = req.session?.error_msg || null;

  if (req.session) {
    delete req.session.success_msg;
    delete req.session.error_msg;
  }

  next();
};
