const express  = require('express');
const router   = express.Router();
const passport = require('passport');

const authController = require('../controllers/authController');
const Product = require('../models/Product');
const Wishlist = require('../models/Wishlist');
const Category = require('../models/Category');
const {
  signupValidation,
  loginValidation,
  forgotPasswordValidation,
  resetPasswordValidation,
  verifyOtpValidation
} = require('../validations/authValidation');

const {
  isAuthenticated,
  isGuest
} = require('../middleware/auth/authMiddleware');
const nocache         = require('../middleware/security/nocache');
const validateRequest = require('../middleware/validation/validateRequest');


// ─── Root ─────────────────────────────────────────────────────────────────────

router.get('/', (req, res) => {
  res.redirect('/home');
});

router.get('/home', async (req, res, next) => {
  try {
    // Fetch 3 latest listed and un-deleted products
    const featuredProducts = await Product.find({ isDeleted: false, isListed: true })
      .populate('category')
      .sort({ createdAt: -1 })
      .limit(3);

    // Fetch active and listed categories for home page
    const categories = await Category.find({ isDeleted: false, isListed: true }).lean();

    // Self-healing check: populate variantStocks if empty
    for (const prod of featuredProducts) {
      if (!prod.variantStocks || prod.variantStocks.length === 0) {
        await prod.save(); // pre-save hook will populate variantStocks
      }
    }

    let wishlistProductIds = [];
    if (res.locals.user) {
      const wishlist = await Wishlist.findOne({ user: res.locals.user._id });
      if (wishlist) {
        wishlistProductIds = wishlist.products.map(pId => pId.toString());
      }
    }

    res.render('user/home', {
      title: 'Livora - Luxury Bridal E-Commerce',
      featuredProducts,
      categories,
      wishlistProductIds,
      user: res.locals.user || null
    });
  } catch (err) {
    next(err);
  }
});


// ─── Auth Routes ──────────────────────────────────────────────────────────────

router.get('/signup',  isGuest, authController.getSignup);
router.post('/signup', isGuest, signupValidation, validateRequest('/signup'), authController.postSignup);

router.get('/verify-otp',  isGuest, authController.getVerifyOtp);
router.post('/verify-otp', isGuest, verifyOtpValidation, validateRequest(), authController.postVerifyOtp);
router.post('/resend-otp', isGuest, authController.postResendOtp);

router.get('/login',  isGuest, authController.getLogin);
router.post('/login', isGuest, loginValidation, validateRequest('/login'), authController.postLogin);

router.get('/forgot-password',  isGuest, authController.getForgotPassword);
router.post('/forgot-password', isGuest, forgotPasswordValidation, validateRequest('/forgot-password'), authController.postForgotPassword);

router.get('/reset-password/:token', isGuest, authController.getResetPassword);
router.post('/reset-password',       isGuest, resetPasswordValidation, validateRequest(), authController.postResetPassword);

router.post('/logout', authController.logout);


// ─── Google OAuth ─────────────────────────────────────────────────────────────
//
// Passport middleware is scoped only to these two routes.
// passport.session() is included so passport.authenticate() can deserialize the
// user during the callback, but we do NOT use it to store the auth identity —
// that is handled by the JWT cookie set in authController.googleCallback().

router.get(
  '/auth/google',
  isGuest,
  passport.initialize(),
  passport.session(),
  passport.authenticate('google', {
    scope: ['profile', 'email'],
    prompt: 'select_account'
  })
);

router.get(
  '/auth/google/callback',
  isGuest,
  passport.initialize(),
  passport.session(),
  (req, res, next) => {
    passport.authenticate('google', (err, user, info) => {
      if (err) return next(err);

      if (!user) {
        req.session.error_msg = info?.message || 'Google login failed.';
        return req.session.save(() => res.redirect('/login'));
      }

      // Set req.user directly — no need for req.logIn() / passport session serialization.
      // The JWT cookie (set in googleCallback) is the auth identity from this point on.
      req.user = user;
      return authController.googleCallback(req, res, next);
    })(req, res, next);
  }
);


module.exports = router;