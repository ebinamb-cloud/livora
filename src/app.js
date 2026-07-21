require('dotenv').config();

const express = require('express');
const path = require('path');
const mongoose = require('mongoose');
const session = require('express-session');
const passport = require('./config/passport');

const { passUserToViews, isAuthenticated } = require('./middleware/auth/authMiddleware');
const nocache = require('./middleware/security/nocache');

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
app.use(express.static(path.join(__dirname, 'public')));



app.set('trust proxy', 1); // 



// const MongoStore = require('connect-mongo');

// const MongoStore = require('connect-mongo');
// console.log(MongoStore);



const { MongoStore } = require('connect-mongo');
console.log(MongoStore);
console.log(typeof MongoStore.create);


const storeConfig = {
  mongoUrl: MONGODB_URI,
  ttl: 24 * 60 * 60
};

const userSession = session({
  name: 'livora.sid',
  secret: process.env.SESSION_SECRET || 'livora_bridal_couture_secret_key_2026',
  resave: false,
  saveUninitialized: false,
  store: MongoStore.create({ ...storeConfig, collectionName: 'sessions' }),
  cookie: {
    secure: false,
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 24 * 60 * 60 * 1000
  }
});

const adminSession = session({
  name: 'livora.admin.sid',
  secret: process.env.SESSION_SECRET || 'livora_bridal_couture_secret_key_2026',
  resave: false,
  saveUninitialized: false,
  store: MongoStore.create({ ...storeConfig, collectionName: 'admin_sessions' }),
  cookie: {
    secure: false,
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 24 * 60 * 60 * 1000
  }
});

app.use((req, res, next) => {
  if (req.path.startsWith('/admin')) {
    adminSession(req, res, next);
  } else {
    userSession(req, res, next);
  }
});

app.use(passport.initialize());
app.use(passport.session());



app.use(passUserToViews);


app.use(nocache);
app.use('/', authRoutes);
app.use('/profile', profileRoutes);
app.use('/address', addressRoutes);
app.use('/admin', adminRoutes);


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


app.use(require('./middleware/error/errorHandler'));



app.listen(PORT, () => {
  console.log(
    `Livora Server running on http://localhost:${PORT}`
  );
});

module.exports = app;