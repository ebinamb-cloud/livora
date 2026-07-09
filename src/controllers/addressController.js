const Address = require('../models/Address');
const { validateAddressWithGoogle } = require('../utils/addressHelper');

// GET: Standalone Add Address page
exports.getAddAddressPage = async (req, res) => {
  try {
    res.render('user/profile/address-new', {
      title: 'Add Address - Livora'
    });
  } catch (error) {
    console.error(error);
    req.session.error_msg = 'Failed to load page.';
    res.redirect('/address');
  }
};

// GET: Standalone Edit Address page
exports.getEditAddressPage = async (req, res) => {
  try {
    const address = await Address.findOne({ _id: req.params.id, userId: req.session.userId });
    if (!address) {
      req.session.error_msg = 'Address not found or unauthorized.';
      return res.redirect('/address');
    }
    res.render('user/profile/address-edit', {
      title: 'Edit Address - Livora',
      address
    });
  } catch (error) {
    console.error(error);
    req.session.error_msg = 'Failed to load address.';
    res.redirect('/address');
  }
};

exports.getAddresses = async (req, res) => {
  try {
    const addresses = await Address.find({ userId: req.session.userId }).sort({ isDefault: -1, createdAt: -1 });
    res.render('user/profile/address', {
      title: 'My Addresses - Livora',
      addresses
    });
  } catch (error) {
    console.error(error);
    req.session.error_msg = 'Failed to load addresses.';
    res.redirect('/profile');
  }
};

exports.postAddAddress = async (req, res) => {
  try {
    const { fullName, phone, alternatePhone, house, street, landmark, city, district, state, country, pincode, addressType } = req.body;

    // Basic Validation API mockup
    if (!/^\d{6}$/.test(pincode)) {
      req.session.error_msg = 'Enter a valid PIN Code.';
      return res.redirect('/address');
    }
    if (!/^[6-9]\d{9}$/.test(phone)) {
      req.session.error_msg = 'Enter a valid mobile number.';
      return res.redirect('/address');
    }

    // Google Maps API Validation

    const isValidLocation = await validateAddressWithGoogle(pincode, city, district, state, country);
    if (!isValidLocation) {
      req.session.error_msg = 'The entered address does not match the selected location. Please enter a valid address.';
      return res.redirect('/address/new');
    }

    const addressCount = await Address.countDocuments({ userId: req.session.userId });
    const isDefault = addressCount === 0; // Make default if it's the first address

    const newAddress = new Address({
      userId: req.session.userId,
      fullName, phone, alternatePhone, house, street, landmark, city, district, state, country, pincode, addressType,
      isDefault
    });

    await newAddress.save();
    req.session.success_msg = 'Address added successfully.';
    res.redirect('/address');
  } catch (error) {
    console.error(error);
    req.session.error_msg = 'Failed to add address.';
    res.redirect('/address/new');
  }
};

exports.postEditAddress = async (req, res) => {
  try {
    const addressId = req.params.id;
    const { fullName, phone, alternatePhone, house, street, landmark, city, district, state, country, pincode, addressType } = req.body;

    // Validation
    if (!/^\d{6}$/.test(pincode)) {
      req.session.error_msg = 'Enter a valid PIN Code.';
      return res.redirect('/address');
    }
    if (!/^[6-9]\d{9}$/.test(phone)) {
      req.session.error_msg = 'Enter a valid mobile number.';
      return res.redirect('/address');
    }

    // Google Maps API Validation

    const isValidLocation = await validateAddressWithGoogle(pincode, city, district, state, country);
    if (!isValidLocation) {
      req.session.error_msg = 'The entered address does not match the selected location. Please enter a valid address.';
      return res.redirect(`/address/edit/${addressId}`);
    }

    // Verify ownership
    const address = await Address.findOne({ _id: addressId, userId: req.session.userId });
    if (!address) {
      req.session.error_msg = 'Address not found or unauthorized.';
      return res.redirect('/address');
    }

    await Address.findByIdAndUpdate(addressId, {
      fullName, phone, alternatePhone, house, street, landmark, city, district, state, country, pincode, addressType
    });

    req.session.success_msg = 'Address updated successfully.';
    res.redirect('/address');
  } catch (error) {
    console.error(error);
    req.session.error_msg = 'Failed to update address.';
    res.redirect(`/address/edit/${req.params.id}`);
  }
};

exports.postDeleteAddress = async (req, res) => {
  try {
    const addressId = req.params.id;
    const address = await Address.findOneAndDelete({ _id: addressId, userId: req.session.userId });
    
    if (!address) {
      req.session.error_msg = 'Address not found or unauthorized.';
      return res.redirect('/address');
    }

    // If default was deleted, make another address default if one exists
    if (address.isDefault) {
      const nextAddress = await Address.findOne({ userId: req.session.userId });
      if (nextAddress) {
        nextAddress.isDefault = true;
        await nextAddress.save();
      }
    }

    req.session.success_msg = 'Address deleted successfully.';
    res.redirect('/address');
  } catch (error) {
    console.error(error);
    req.session.error_msg = 'Failed to delete address.';
    res.redirect('/address');
  }
};

exports.postSetDefaultAddress = async (req, res) => {
  try {
    const addressId = req.params.id;

    // First remove default from all other user addresses
    await Address.updateMany({ userId: req.session.userId }, { isDefault: false });

    // Set the selected one to default
    const updated = await Address.findOneAndUpdate(
      { _id: addressId, userId: req.session.userId },
      { isDefault: true }
    );

    if (!updated) {
      req.session.error_msg = 'Address not found or unauthorized.';
      return res.redirect('/address');
    }

    req.session.success_msg = 'Default address updated.';
    res.redirect('/address');
  } catch (error) {
    console.error(error);
    req.session.error_msg = 'Failed to set default address.';
    res.redirect('/address');
  }
};
