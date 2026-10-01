import express from 'express';
import * as addressController from '../../controllers/user/addressController.js';
import { isAuthenticated } from '../../middleware/auth/authMiddleware.js';
import nocache from '../../middleware/security/nocache.js';
import { addressValidation } from '../../validations/user/addressValidation.js';

const router = express.Router();

router.use(isAuthenticated, nocache);

router.get('/', addressController.getAddresses);

router.get('/new', addressController.getAddAddressPage);
router.post(
  '/add',
  addressValidation,
  addressController.postAddAddress
);

router.get('/edit/:id', addressController.getEditAddressPage);
router.post(
  '/edit/:id',
  addressValidation,
  addressController.postEditAddress
);

router.post('/delete/:id', addressController.postDeleteAddress);

router.post('/set-default/:id', addressController.postSetDefaultAddress);

export default router;
