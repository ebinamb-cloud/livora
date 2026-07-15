const express = require('express');
const router = express.Router();
const addressController = require('../controllers/addressController');
const { isAuthenticated, nocache } = require('../middleware/authMiddleware');
const { addressValidation } = require('../validations/addressValidation');

router.use(isAuthenticated, nocache);

router.get('/', addressController.getAddresses);

router.get('/new', addressController.getAddAddressPage);
router.post('/add', addressValidation, addressController.postAddAddress);

router.get('/edit/:id', addressController.getEditAddressPage);
router.post('/edit/:id', addressValidation, addressController.postEditAddress);

router.post('/delete/:id', addressController.postDeleteAddress);

router.post('/set-default/:id', addressController.postSetDefaultAddress);

module.exports = router;
