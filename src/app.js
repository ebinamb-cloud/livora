require('dotenv').config();

const express = require('express');
const path = require('path');
const mongoose = require('mongoose');
const session = require('express-session');
const passport = require('./config/passport');

const { passUserToViews, nocache, isAuthenticated } = require('./middleware/authMiddleware');

const authRoutes = require('./routes/authRoutes');
const profileRoutes = require('./routes/profileRoutes');
const addressRoutes = require('./routes/addressRoutes');
const adminRoutes = require('./routes/adminRoutes');

const app = express();
const PORT = process.env.PORT || 3000;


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



const expressLayouts = require('express-ejs-layouts');

app.use(expressLayouts);
app.set('layout', 'layouts/layout');
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));



app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'resources')));



app.set('trust proxy', 1); // 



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

app.use(passport.initialize());
app.use(passport.session());



app.use(passUserToViews);


app.use(nocache);
app.use('/', authRoutes);
app.use('/profile', profileRoutes);
app.use('/address', addressRoutes);
app.use('/admin', adminRoutes);

// Placeholder protected routes for future implementation
app.use(['/cart', '/wishlist', '/orders', '/checkout'], isAuthenticated, (req, res) => {
  res.redirect('/home');
});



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



app.listen(PORT, () => {
  console.log(
    `Livora Server running on http://localhost:${PORT}`
  );
});

module.exports = app;