const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const User = require('../models/User');

// Configure Google Strategy
const clientID = process.env.GOOGLE_CLIENT_ID || 'DUMMY_CLIENT_ID';
const clientSecret = process.env.GOOGLE_CLIENT_SECRET || 'DUMMY_CLIENT_SECRET';

if (clientID === 'DUMMY_CLIENT_ID' || clientSecret === 'DUMMY_CLIENT_SECRET') {
  console.warn('==================================================');
  console.warn('WARNING: Google OAuth credentials are not set in .env.');
  console.warn('Google Login will fail at runtime if clicked.');
  console.warn('==================================================');
}

passport.use(new GoogleStrategy({
    clientID: clientID,
    clientSecret: clientSecret,
    callbackURL: '/auth/google/callback',
    passReqToCallback: true
  },
  async (req, accessToken, refreshToken, profile, done) => {
    try {
      const email = profile.emails[0].value;
      const profileImage = profile.photos && profile.photos[0] ? profile.photos[0].value : '';
      
      // 1. Search for user by googleId
      let user = await User.findOne({ googleId: profile.id });
      if (user) {
        if (user.isBlocked) {
          return done(null, false, { message: 'Account blocked.' });
        }
        return done(null, user);
      }

      // 2. Search for user by email (if they registered via form but are logging in via Google now)
      user = await User.findOne({ email: email.toLowerCase() });
      if (user) {
        if (user.isBlocked) {
          return done(null, false, { message: 'Account blocked.' });
        }
        // Link Google ID to existing account
        user.googleId = profile.id;
        user.isVerified = true; // Google verified email
        if (!user.profileImage) {
          user.profileImage = profileImage;
        }
        await user.save();
        return done(null, user);
      }

      // 3. Create a brand new user
      // Retrieve referral if stored in session prior to Google Redirect
      const sessionReferral = req.session.referralCode;
      let referredBy = null;

      if (sessionReferral) {
        const referrer = await User.findOne({ referralCode: sessionReferral.trim().toUpperCase() });
        if (referrer) {
          referredBy = referrer.referralCode;
          referrer.walletBalance += 100; // Referrer gets 100
          await referrer.save();
        }
      }

      const newUser = new User({
        name: profile.displayName || `${profile.name.givenName} ${profile.name.familyName}`,
        email: email.toLowerCase(),
        googleId: profile.id,
        profileImage: profileImage,
        isVerified: true,
        referredBy: referredBy,
        walletBalance: referredBy ? 50 : 0 // Referred user gets 50 if referral valid
      });

      await newUser.save();
      
      // Clear referral from session
      delete req.session.referralCode;

      return done(null, newUser);
    } catch (error) {
      return done(error, null);
    }
  }
));

passport.serializeUser((user, done) => {
  done(null, user.id);
});

passport.deserializeUser(async (id, done) => {
  try {
    const user = await User.findById(id);
    done(null, user);
  } catch (error) {
    done(error, null);
  }
});

module.exports = passport;
