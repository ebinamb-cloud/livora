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
const checkoutRoutes = require('./routes/checkoutRoutes');
const orderRoutes = require('./routes/orderRoutes');
const walletRoutes = require('./routes/walletRoutes');
const referralRoutes = require('./routes/referralRoutes');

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

app.use(express.urlencoded({ limit: '10mb', extended: true }));
app.use(express.json({ limit: '10mb' }));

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

app.use('/checkout', checkoutRoutes);
app.use('/orders', orderRoutes);
app.use('/wallet', walletRoutes);
app.use('/', referralRoutes);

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

  res.status(404).render('errors/404', {
    title: '404 - Page Not Found'
  });
});

// ---------------- ERROR HANDLER ----------------

app.use(require('./middleware/error/errorHandler'));

// ---------------- SERVER ----------------

app.listen(PORT, () => {
  console.log(`Livora Server running on http://localhost:${PORT}`);
});

module.exports = app;