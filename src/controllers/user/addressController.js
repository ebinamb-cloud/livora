import * as addressService from '../../services/user/addressService.js';
import { validateAddressWithGoogle } from '../../utils/addressHelper.js';
import catchAsync from '../../utils/catchAsync.js';
import AppError from '../../utils/AppError.js';

export const getAddAddressPage = (req, res) => {
  const from = (req && req.query && req.query.from) || (req && req.body && req.body.from) || '';
  const oldInput = req.session.oldInput || {};
  delete req.session.oldInput;

  const errors = req.session.validationErrors || [];
  delete req.session.validationErrors;

  const success_msg = req.session.success_msg || null;
  delete req.session.success_msg;

  const error_msg = req.session.error_msg || null;
  delete req.session.error_msg;

  const topErrorMsg = errors && errors.length > 0 ? null : error_msg;

  res.render('user/profile/address-new', {
    title: 'Add Address - Livora',
    from,
    oldInput,
    errors,
    success_msg,
    error_msg: topErrorMsg,
  });
};

export const getEditAddressPage = catchAsync(async (req, res, next) => {
  const from = (req && req.query && req.query.from) || (req && req.body && req.body.from) || '';
  const address = await addressService.getAddressById(req.params.id, req.user._id);

  const oldInput = req.session.oldInput || {};
  delete req.session.oldInput;

  const errors = req.session.validationErrors || [];
  delete req.session.validationErrors;

  const success_msg = req.session.success_msg || null;
  delete req.session.success_msg;

  const error_msg = req.session.error_msg || null;
  delete req.session.error_msg;

  const topErrorMsg = errors && errors.length > 0 ? null : error_msg;

  res.render('user/profile/address-edit', {
    title: 'Edit Address - Livora',
    address,
    from,
    oldInput,
    errors,
    success_msg,
    error_msg: topErrorMsg,
  });
});

export const getAddresses = catchAsync(async (req, res, next) => {
  const addresses = await addressService.getAddresses(req.user._id);

  const success_msg = req.session.success_msg || null;
  delete req.session.success_msg;
  const error_msg = req.session.error_msg || null;
  delete req.session.error_msg;

  res.render('user/profile/address', {
    title: 'My Addresses - Livora',
    addresses,
    success_msg,
    error_msg,
  });
});

export const postAddAddress = catchAsync(async (req, res, next) => {
  const from = (req && req.query && req.query.from) || (req && req.body && req.body.from) || '';
  const {
    fullName,
    phone,
    alternatePhone,
    house,
    street,
    landmark,
    city,
    district,
    state,
    country,
    pincode,
    addressType,
    isDefault,
  } = req.body || {};

  const isValidLocation = await validateAddressWithGoogle(pincode, city, district, state, country);
  if (!isValidLocation) {
    req.session.error_msg =
      'The entered address does not match the selected location. Please enter a valid address.';
    req.session.oldInput = req.body;
    const redirectTarget = from === 'checkout' ? '/address/new?from=checkout' : '/address/new';
    return res.redirect(redirectTarget);
  }

  await addressService.createAddress(req.user._id, {
    fullName,
    phone,
    alternatePhone,
    house,
    street,
    landmark,
    city,
    district,
    state,
    country,
    pincode,
    addressType,
    isDefault,
  });

  req.session.success_msg = 'Address added successfully.';
  if (from === 'checkout') {
    return res.redirect('/checkout');
  }
  res.redirect('/address');
});

export const postEditAddress = catchAsync(async (req, res, next) => {
  const from = (req && req.query && req.query.from) || (req && req.body && req.body.from) || '';
  const addressId = req.params.id;
  const {
    fullName,
    phone,
    alternatePhone,
    house,
    street,
    landmark,
    city,
    district,
    state,
    country,
    pincode,
    addressType,
    isDefault,
  } = req.body || {};

  const isValidLocation = await validateAddressWithGoogle(pincode, city, district, state, country);
  if (!isValidLocation) {
    req.session.error_msg =
      'The entered address does not match the selected location. Please enter a valid address.';
    req.session.oldInput = req.body;
    const redirectTarget =
      from === 'checkout'
        ? `/address/edit/${addressId}?from=checkout`
        : `/address/edit/${addressId}`;
    return res.redirect(redirectTarget);
  }

  await addressService.updateAddress(addressId, req.user._id, {
    fullName,
    phone,
    alternatePhone,
    house,
    street,
    landmark,
    city,
    district,
    state,
    country,
    pincode,
    addressType,
    isDefault,
  });

  req.session.success_msg = 'Address updated successfully.';
  if (from === 'checkout') {
    return res.redirect('/checkout');
  }
  res.redirect('/address');
});

export const postDeleteAddress = catchAsync(async (req, res, next) => {
  await addressService.deleteAddress(req.params.id, req.user._id);

  req.session.success_msg = 'Address deleted successfully.';
  res.redirect('/address');
});

export const postSetDefaultAddress = catchAsync(async (req, res, next) => {
  await addressService.setDefaultAddress(req.params.id, req.user._id);

  req.session.success_msg = 'Default address updated.';
  res.redirect('/address');
});
