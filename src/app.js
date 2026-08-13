// require('dotenv').config();

// const express    = require('express');
// const path       = require('path');
// const mongoose   = require('mongoose');
// const session    = require('express-session');
// // const cookieParser = require('cookie-parser');
// const passport   = require('./config/passport'); 

// // Auth middleware
// const { passUserToViews, isAuthenticated } = require('./middleware/auth/authMiddleware');
// const nocache = require('./middleware/security/nocache');

// // Routes
// const authRoutes    = require('./routes/authRoutes');
// const profileRoutes = require('./routes/profileRoutes');
// const addressRoutes = require('./routes/addressRoutes');
// const adminRoutes   = require('./routes/adminRoutes');

// const app  = express();
// const PORT = process.env.PORT || 3000;

// const MONGODB_URI =
//   process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/livora';

// mongoose
//   .connect(MONGODB_URI)
//   .catch((err) => {
//     console.error('MongoDB database connection error:', err.message);
//   });


// // ─── View Engine ──────────────────────────────────────────────────────────────

// const expressLayouts = require('express-ejs-layouts');

// app.use(expressLayouts);
// app.set('layout', 'layouts/layout');
// app.set('view engine', 'ejs');
// app.set('views', path.join(__dirname, 'views'));


// // ─── Body / Static ────────────────────────────────────────────────────────────

// app.use(express.json());
// app.use(express.urlencoded({ extended: true }));
// app.use(express.static(path.join(__dirname, 'resources')));
// app.use(express.static(path.join(__dirname, 'public')));


// // ─── Cookie Parser ────────────────────────────────────────────────────────────
// // Required to read HttpOnly JWT cookies set by jwtHelper.

// // app.use(cookieParser());

// app.set('trust proxy', 1);


// // ─── Session (for flash messages and OTP temp state only) ────────────────────
// //
// // JWT cookies are the source of truth for AUTH IDENTITY.
// // express-session is kept exclusively for:
// //   - Flash messages  (success_msg / error_msg)
// //   - OTP flows       (pendingUser, otpEmail, otpType, otpExpiry, resendCount)
// //   - Admin OTP wizard (adminResetOtp, adminResetToken …)
// //   - Edit-email multi-step (editEmail object)
// //   - returnTo        (post-login redirect destination)
// //
// // No userId / adminId / isLoggedIn / adminLoggedIn are stored here anymore.

// const { MongoStore } = require('connect-mongo');

// const sessionStore = MongoStore.create({
//   mongoUrl: MONGODB_URI,
//   collectionName: 'sessions',
//   ttl: 24 * 60 * 60 // 1 day
// });

// const sessionMiddleware = session({
//   name: 'livora.sid',
//   secret: process.env.SESSION_SECRET || 'livora_bridal_couture_secret_key_2026',
//   resave: false,
//   saveUninitialized: false,
//   store: sessionStore,
//   cookie: {
//     secure: false,    // set to true in production with HTTPS
//     httpOnly: true,
//     sameSite: 'lax',
//     maxAge: 24 * 60 * 60 * 1000  // 1 day
//   }
// });

// // Single session for all routes (admin OTP wizard also needs this)
// app.use(sessionMiddleware);

// app.use(passport.initialize());
// app.use(passport.session());



// // ─── Global Middleware ────────────────────────────────────────────────────────

// // Populates res.locals.user from JWT cookie (and passes flash messages)
// app.use(passUserToViews);

// app.use(nocache);


// // ─── Routes ───────────────────────────────────────────────────────────────────

// app.use('/', authRoutes);
// app.use('/profile', profileRoutes);
// app.use('/address', addressRoutes);
// app.use('/admin', adminRoutes);


// // Placeholder routes for future features — guard with isAuthenticated
// app.use(['/cart', '/wishlist', '/orders', '/checkout'], isAuthenticated, (req, res) => {
//   res.redirect('/home');
// });


// // ─── 404 Fallback ─────────────────────────────────────────────────────────────

// app.use((req, res) => {
//   if (
//     req.xhr ||
//     req.headers.accept?.includes('json') ||
//     req.headers['x-requested-with'] === 'XMLHttpRequest'
//   ) {
//     return res.status(404).json({ success: false, message: 'Resource not found' });
//   }

//   if (req.path.startsWith('/admin')) {
//     return res.redirect('/admin/login');
//   }

//   return res.redirect('/home');
// });


// // ─── Global Error Handler ─────────────────────────────────────────────────────

// app.use(require('./middleware/error/errorHandler'));


// // ─── Start Server ─────────────────────────────────────────────────────────────

// app.listen(PORT, () => {
// });

// module.exports = app;












require('dotenv').config();

const express = require('express');
const path = require('path');
const mongoose = require('mongoose');
const session = require('express-session');
const passport = require('./config/passport');
const { MongoStore } = require('connect-mongo');
const expressLayouts = require('express-ejs-layouts');

// Middleware
const { passUserToViews, isAuthenticated } = require('./middleware/auth/authMiddleware');
const nocache = require('./middleware/security/nocache');

// Routes
const authRoutes = require('./routes/authRoutes');
const profileRoutes = require('./routes/profileRoutes');
const addressRoutes = require('./routes/addressRoutes');
const adminRoutes = require('./routes/adminRoutes');
const shopRoutes = require('./routes/shopRoutes');
const cartRoutes = require('./routes/cartRoutes');
const wishlistRoutes = require('./routes/wishlistRoutes');

const app = express();
const PORT = process.env.PORT || 3000;

const MONGODB_URI =
  process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/livora';

// ---------------- DATABASE ----------------

mongoose
  .connect(MONGODB_URI)
  .then(() => console.log('MongoDB connected. Successfully connected to database.'))
  .catch((err) => console.error('MongoDB connection error:', err.message));

// ---------------- VIEW ENGINE ----------------

app.use(expressLayouts);
app.set('layout', 'layouts/layout');
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
// app.locals.getImageUrl = require('./utils/imageHelpers').getImageUrl;

// ---------------- BODY PARSER ----------------

app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// ---------------- STATIC ----------------

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.static(path.join(__dirname, 'resources')));

// ---------------- SESSION STORES ----------------

app.set('trust proxy', 1);

const userSessionStore = MongoStore.create({
  mongoUrl: MONGODB_URI,
  collectionName: 'user_sessions',
  ttl: 24 * 60 * 60
});

const adminSessionStore = MongoStore.create({
  mongoUrl: MONGODB_URI,
  collectionName: 'admin_sessions',
  ttl: 24 * 60 * 60
});

const userSessionMiddleware = session({
  name: 'livora.user.sid',
  secret:
    process.env.SESSION_SECRET ||
    'livora_user_bridal_couture_secret_key_2026',
  resave: false,
  saveUninitialized: false,
  store: userSessionStore,
  cookie: {
    httpOnly: true,
    secure: false,
    sameSite: 'lax',
    maxAge: 24 * 60 * 60 * 1000
  }
});

const adminSessionMiddleware = session({
  name: 'livora.admin.sid',
  secret:
    process.env.ADMIN_SESSION_SECRET ||
    'livora_admin_bridal_couture_secret_key_2026',
  resave: false,
  saveUninitialized: false,
  store: adminSessionStore,
  cookie: {
    httpOnly: true,
    secure: false,
    sameSite: 'lax',
    maxAge: 24 * 60 * 60 * 1000
  }
});

// ---------------- ADMIN ROUTES & MIDDLEWARE ----------------

app.use('/admin', adminSessionMiddleware, adminRoutes);

// ---------------- USER ROUTES & MIDDLEWARE ----------------

app.use(userSessionMiddleware);
app.use(passport.initialize());
app.use(passport.session());
app.use(passUserToViews);
app.use(nocache);

app.use('/', authRoutes);
app.use('/', shopRoutes);
app.use('/cart', cartRoutes);
app.use('/wishlist', wishlistRoutes);
app.use('/profile', profileRoutes);
app.use('/address', addressRoutes);

// Protected placeholder routes
app.use(
  ['/orders', '/checkout'],
  isAuthenticated,
  (req, res) => {
    res.redirect('/home');
  }
);

// ---------------- 404 ----------------

app.use((req, res) => {
  if (
    req.xhr ||
    req.headers.accept?.includes('json') ||
    req.headers['x-requested-with'] === 'XMLHttpRequest'
  ) {
    return res
      .status(404)
      .json({ success: false, message: 'Resource not found' });
  }

  if (req.path.startsWith('/admin')) {
    return res.redirect('/admin/login');
  }

  res.redirect('/home');
});

// ---------------- ERROR HANDLER ----------------

app.use(require('./middleware/error/errorHandler'));

// ---------------- SERVER ----------------

app.listen(PORT, () => {
  console.log(`Livora Server running on http://localhost:${PORT}`);
});

module.exports = app;