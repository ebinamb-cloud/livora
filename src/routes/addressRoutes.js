const express = require('express');
const router = express.Router();
const addressController = require('../controllers/addressController');
const { isAuthenticated } = require('../middleware/auth/authMiddleware');
const nocache = require('../middleware/security/nocache');
const { addressValidation } = require('../validations/addressValidation');
const validateRequest = require('../middleware/validation/validateRequest');

router.use(isAuthenticated, nocache);

router.get('/', addressController.getAddresses);

router.get('/new', addressController.getAddAddressPage);
router.post(
  '/add',
  addressValidation,
  validateRequest((req) =>
    (req && req.query && req.query.from === 'checkout') || (req && req.body && req.body.from === 'checkout') ? '/address/new?from=checkout' : '/address/new'
  ),
  addressController.postAddAddress
);

router.get('/edit/:id', addressController.getEditAddressPage);
router.post(
  '/edit/:id',
  addressValidation,
  validateRequest((req) =>
    (req && req.query && req.query.from === 'checkout') || (req && req.body && req.body.from === 'checkout')
      ? `/address/edit/${req.params && req.params.id}?from=checkout`
      : `/address/edit/${req.params && req.params.id}`
  ),
  addressController.postEditAddress
);

router.post('/delete/:id', addressController.postDeleteAddress);

router.post('/set-default/:id', addressController.postSetDefaultAddress);

module.exports = router;
