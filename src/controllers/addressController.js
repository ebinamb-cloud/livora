const Address = require('../models/Address');
const { validateAddressWithGoogle } = require('../utils/addressHelper');

exports.getAddAddressPage = async (req, res) => {
  try {
    const oldInput = req.session.oldInput;
    delete req.session.oldInput;
    res.render('user/profile/address-new', {
      title: 'Add Address - Livora',
      oldInput
    });
  } catch (error) {
    console.error(error);
    req.session.error_msg = 'Failed to load page.';
    res.redirect('/address');
  }
};

exports.getEditAddressPage = async (req, res) => {
  try {
    const address = await Address.findOne({ _id: req.params.id, userId: req.session.userId });
    if (!address) {
      req.session.error_msg = 'Address not found or unauthorized.';
      return res.redirect('/address');
    }
    const oldInput = req.session.oldInput;
    delete req.session.oldInput;
    res.render('user/profile/address-edit', {
      title: 'Edit Address - Livora',
      address,
      oldInput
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

    if (!/^\d{6}$/.test(pincode)) {
      req.session.error_msg = 'Enter a valid PIN Code.';
      req.session.oldInput = req.body;
      return res.redirect('/address/new');
    }
    if (!/^[6-9]\d{9}$/.test(phone)) {
      req.session.error_msg = 'Enter a valid mobile number.';
      req.session.oldInput = req.body;
      return res.redirect('/address/new');
    }


    const isValidLocation = await validateAddressWithGoogle(pincode, city, district, state, country);
    if (!isValidLocation) {
      req.session.error_msg = 'The entered address does not match the selected location. Please enter a valid address.';
      req.session.oldInput = req.body;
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
    req.session.oldInput = req.body;
    res.redirect('/address/new');
  }
};

exports.postEditAddress = async (req, res) => {
  try {
    const addressId = req.params.id;
    const { fullName, phone, alternatePhone, house, street, landmark, city, district, state, country, pincode, addressType } = req.body;

  
    if (!/^\d{6}$/.test(pincode)) {
      req.session.error_msg = 'Enter a valid PIN Code.';
      req.session.oldInput = req.body;
      return res.redirect(`/address/edit/${addressId}`);
    }
    if (!/^[6-9]\d{9}$/.test(phone)) {
      req.session.error_msg = 'Enter a valid mobile number.';
      req.session.oldInput = req.body;
      return res.redirect(`/address/edit/${addressId}`);
    }


    const isValidLocation = await validateAddressWithGoogle(pincode, city, district, state, country);
    if (!isValidLocation) {
      req.session.error_msg = 'The entered address does not match the selected location. Please enter a valid address.';
      req.session.oldInput = req.body;
      return res.redirect(`/address/edit/${addressId}`);
    }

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
    req.session.oldInput = req.body;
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

    await Address.updateMany({ userId: req.session.userId }, { isDefault: false });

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
