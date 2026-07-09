const express = require('express');
const router = express.Router();
const addressController = require('../controllers/addressController');
const { isAuthenticated, nocache } = require('../middleware/authMiddleware');
const { addressValidation } = require('../validations/addressValidation');

router.use(isAuthenticated, nocache);

// Address Dashboard
router.get('/', addressController.getAddresses);

// Address: Add page (standalone)
router.get('/new', addressController.getAddAddressPage);
router.post('/add', addressValidation, addressController.postAddAddress);

// Address: Edit page (standalone)
router.get('/edit/:id', addressController.getEditAddressPage);
router.post('/edit/:id', addressValidation, addressController.postEditAddress);

// Delete Address
router.post('/delete/:id', addressController.postDeleteAddress);

// Set Default Address
router.post('/set-default/:id', addressController.postSetDefaultAddress);

module.exports = router;
