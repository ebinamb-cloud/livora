const express = require('express');
const router = express.Router();
const profileController = require('../controllers/profileController');
const { isAuthenticated } = require('../middleware/auth/authMiddleware');
const nocache = require('../middleware/security/nocache');
const { uploadProfileImage } = require('../middleware/upload/uploadMiddleware');
const {
  editProfileValidation,
  changePasswordValidation,
  verifyCurrentOtpValidation,
  checkEmailAvailabilityValidation,
  sendNewEmailOtpValidation,
  verifyNewOtpValidation,
  resendEditEmailOtpValidation
} = require('../validations/profileValidation');
const validateRequest = require('../middleware/validation/validateRequest');

router.use(isAuthenticated, nocache);

router.get('/', profileController.getProfile);

router.get('/edit', profileController.getEditProfile);
router.post('/edit', uploadProfileImage, editProfileValidation, validateRequest('/profile/edit'), profileController.postEditProfile);
router.post('/preserve-draft', profileController.preserveDraft);


router.get('/edit-email', profileController.getEditEmail);
router.post('/edit-email/send-current-otp', profileController.sendCurrentEmailOtp);
router.post('/edit-email/verify-current-otp', verifyCurrentOtpValidation, validateRequest(), profileController.verifyCurrentEmailOtp);
router.post('/edit-email/check-availability', checkEmailAvailabilityValidation, validateRequest(), profileController.checkEmailAvailability);
router.post('/edit-email/send-new-otp', sendNewEmailOtpValidation, validateRequest(), profileController.sendNewEmailOtp);
router.post('/edit-email/verify-new-otp', verifyNewOtpValidation, validateRequest(), profileController.verifyNewEmailOtp);
router.post('/edit-email/resend-otp', resendEditEmailOtpValidation, validateRequest(), profileController.resendEditEmailOtp);


router.get('/change-password', profileController.getChangePassword);
router.post('/change-password', changePasswordValidation, validateRequest('/profile/change-password'), profileController.postChangePassword);

module.exports = router;
