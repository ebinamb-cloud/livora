import Address from '../../models/Address.js';
import AppError from '../../utils/AppError.js';

export const getAddresses = async (userId) => {
  return await Address.find({ userId }).sort({ isDefault: -1, createdAt: -1 });
};

export const getAddressById = async (id, userId) => {
  const address = await Address.findOne({ _id: id, userId });

  if (!address) {
    throw new AppError('Address not found', 404);
  }

  return address;
};

export const createAddress = async (userId, data) => {
  const count = await Address.countDocuments({ userId });

  if (data.isDefault || count === 0) {
    await Address.updateMany({ userId }, { isDefault: false });
  }

  const address = new Address({
    ...data,
    userId,
    isDefault: data.isDefault === 'on' || count === 0,
  });

  return await address.save();
};

export const updateAddress = async (id, userId, data) => {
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
      isDefault: data.isDefault === 'on',
    },
    {
      returnDocument: 'after',
      runValidators: true,
    }
  );
};

export const deleteAddress = async (id, userId) => {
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

export const setDefaultAddress = async (id, userId) => {
  const address = await Address.findOne({ _id: id, userId });

  if (!address) {
    throw new AppError('Address not found', 404);
  }

  await Address.updateMany({ userId }, { isDefault: false });

  address.isDefault = true;
  await address.save();
};
