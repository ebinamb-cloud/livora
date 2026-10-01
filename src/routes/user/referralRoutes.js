import express from 'express';
import * as referralController from '../../controllers/user/referralController.js';
import { isAuthenticated } from '../../middleware/auth/authMiddleware.js';

const router = express.Router();

// User Referral Route
router.get('/referral', isAuthenticated, referralController.getReferralPage);

export default router;
