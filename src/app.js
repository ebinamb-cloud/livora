// Load environment variables
require('dotenv').config();

const express = require('express');
const path = require('path');
const mongoose = require('mongoose');
const session = require('express-session');
const passport = require('./config/passport');

const { passUserToViews, nocache } = require('./middleware/authMiddleware');

const authRoutes = require('./routes/authRoutes');
const profileRoutes = require('./routes/profileRoutes');
const addressRoutes = require('./routes/addressRoutes');
const adminRoutes = require('./routes/adminRoutes');

const app = express();
const PORT = process.env.PORT || 3000;

// ================= DATABASE =================

const MONGODB_URI =
  process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/livora';

mongoose
  .connect(MONGODB_URI)
  .then(() =>
    console.log('MongoDB connected. Successfully connected to database.')
  )
  .catch((err) => {
    console.error('MongoDB database connection error:', err.message);
  });

// ================= VIEW ENGINE =================

const expressLayouts = require('express-ejs-layouts');

app.use(expressLayouts);
app.set('layout', 'layouts/layout');
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// ================= MIDDLEWARE =================

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'resources')));

// ================= SESSION =================

app.set('trust proxy', 1); // trust first proxy for secure cookies

// app.use(
//   session({
//     secret:
//       process.env.SESSION_SECRET ||
//       'livora_bridal_couture_secret_key_2026',
//     resave: false,
//     saveUninitialized: false,
//     cookie: {
//       secure: false, // Set to false to prevent local HTTP testing cookie drops
//       httpOnly: true,
//       sameSite: 'lax',
//       maxAge: 24 * 60 * 60 * 1000
//     }
//   })
// );

const { MongoStore } = require('connect-mongo');
app.use(
  session({
    secret: process.env.SESSION_SECRET || 'livora_bridal_couture_secret_key_2026',
    resave: false,
    saveUninitialized: false,
    store: MongoStore.create({
      mongoUrl: MONGODB_URI,
      collectionName: 'sessions',
      ttl: 24 * 60 * 60
    }),
    cookie: {
      secure: false,
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 24 * 60 * 60 * 1000
    }
  })
);
// ================= PASSPORT =================

app.use(passport.initialize());
app.use(passport.session());

// ================= GLOBAL USER =================

app.use(passUserToViews);

// ================= ROUTES =================
app.use(nocache);
app.use('/', authRoutes);
app.use('/profile', profileRoutes);
app.use('/address', addressRoutes);
app.use('/admin', adminRoutes);

// ================= 404 =================

app.use((req, res) => {
  if (req.xhr || req.headers.accept?.includes('json') || req.headers['x-requested-with'] === 'XMLHttpRequest') {
    return res.status(404).json({ success: false, message: 'Resource not found' });
  }

  if (req.path.startsWith('/admin')) {
    if (req.session?.adminLoggedIn) {
      return res.redirect('/admin/dashboard');
    }
    return res.redirect('/admin/login');
  }

  return res.redirect('/home');
});

// ================= ERROR HANDLER =================

app.use((err, req, res, next) => {
  console.error(err);

  if (req.xhr || req.headers.accept?.includes('json') || req.headers['x-requested-with'] === 'XMLHttpRequest') {
    return res.status(500).json({ success: false, message: 'Internal Server Error' });
  }

  if (req.path.startsWith('/admin')) {
    if (req.session?.adminLoggedIn) {
      return res.redirect('/admin/dashboard');
    }
    return res.redirect('/admin/login');
  }

  return res.redirect('/home');
});

// ================= START =================

app.listen(PORT, () => {
  console.log(
    `Livora Server running on http://localhost:${PORT}`
  );
});

module.exports = app;