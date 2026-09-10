const Address = require('../models/Address');
const AppError = require('../utils/AppError');

exports.getAddresses = async (userId) => {
  return await Address.find({ userId }).sort({ isDefault: -1, createdAt: -1 });
};

exports.getAddressById = async (id, userId) => {
  const address = await Address.findOne({ _id: id, userId });

  if (!address) {
    throw new AppError('Address not found', 404);
  }

  return address;
};

exports.createAddress = async (userId, data) => {
  const count = await Address.countDocuments({ userId });

  if (data.isDefault || count === 0) {
    await Address.updateMany({ userId }, { isDefault: false });
  }

  const address = new Address({
    ...data,
    userId,
    isDefault: data.isDefault === 'on' || count === 0
  });

  return await address.save();
};

exports.updateAddress = async (id, userId, data) => {
  const address = await Address.findOne({ _id: id, userId });

  if (!address) {
    throw new AppError('Address not found', 404);
  }

  if (data.isDefault === 'on') {
    await Address.updateMany({ userId }, { isDefault: false });
  }

  return await Address.findByIdAndUpdate(
    id,
    {
      ...data,
      isDefault: data.isDefault === 'on'
    },
    {
      returnDocument: 'after',
      runValidators: true
    }
  );
};

exports.deleteAddress = async (id, userId) => {
  const address = await Address.findOne({ _id: id, userId });

  if (!address) {
    throw new AppError('Address not found', 404);
  }

  await Address.findByIdAndDelete(id);

  if (address.isDefault) {
    const latestAddress = await Address.findOne({ userId }).sort({ createdAt: -1 });

    if (latestAddress) {
      latestAddress.isDefault = true;
      await latestAddress.save();
    }
  }
};

exports.setDefaultAddress = async (id, userId) => {
  const address = await Address.findOne({ _id: id, userId });

  if (!address) {
    throw new AppError('Address not found', 404);
  }

  await Address.updateMany({ userId }, { isDefault: false });

  address.isDefault = true;
  await address.save();
};