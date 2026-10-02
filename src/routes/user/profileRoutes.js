import express from 'express';
import * as profileController from '../../controllers/user/profileController.js';
import { isAuthenticated } from '../../middleware/auth/authMiddleware.js';
import nocache from '../../middleware/security/nocache.js';
import { uploadProfileImage } from '../../middleware/upload/uploadMiddleware.js';
import {
  editProfileValidation,
  changePasswordValidation,
  verifyCurrentOtpValidation,
  checkEmailAvailabilityValidation,
  sendNewEmailOtpValidation,
  verifyNewOtpValidation,
  resendEditEmailOtpValidation,
} from '../../validations/user/profileValidation.js';

const router = express.Router();

router.use(isAuthenticated, nocache);

router.get('/', profileController.getProfile);
router.get('/edit', profileController.getEditProfile);
router.put('/edit', uploadProfileImage, editProfileValidation, profileController.postEditProfile);

router.get('/change-password', profileController.getChangePassword);
router.post('/change-password', changePasswordValidation, profileController.postChangePassword);

router.get('/edit-email', profileController.getEditEmail);
router.post('/preserve-draft', profileController.preserveDraft);

router.post('/edit-email/send-current-otp', profileController.sendCurrentEmailOtp);
router.post(
  '/edit-email/verify-current-otp',
  verifyCurrentOtpValidation,
  profileController.verifyCurrentEmailOtp
);
router.post(
  '/edit-email/resend-otp',
  resendEditEmailOtpValidation,
  profileController.resendEditEmailOtp
);

router.post(
  '/edit-email/check-availability',
  checkEmailAvailabilityValidation,
  profileController.checkEmailAvailability
);
router.post(
  '/edit-email/send-new-otp',
  sendNewEmailOtpValidation,
  profileController.sendNewEmailOtp
);
router.post(
  '/edit-email/verify-new-otp',
  verifyNewOtpValidation,
  profileController.verifyNewEmailOtp
);

export default router;
