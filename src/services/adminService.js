const User = require('../models/User');
const bcrypt = require('bcrypt');
const AppError = require('../utils/AppError');

exports.loginAdmin = async (email, password) => {
  const admin = await User.findOne({ email, role: 'admin' });
  if (!admin) {
    throw new AppError('Invalid admin credentials', 401);
  }

  const isMatch = await bcrypt.compare(password, admin.password);
  if (!isMatch) {
    throw new AppError('Invalid admin credentials', 401);
  }

  return admin;
};

exports.getUsers = async (query = '', sort = 'newest', page = 1, limit = 10) => {
  // Build Query
  let filter = { role: 'user' };
  
  if (query) {
    filter.$or = [
      { name: { $regex: query, $options: 'i' } },
      { email: { $regex: query, $options: 'i' } },
      { phone: { $regex: query, $options: 'i' } }
    ];
  }

  // Build Sort
  let sortOption = { createdAt: -1 };
  switch (sort) {
    case 'oldest': sortOption = { createdAt: 1 }; break;
    case 'name_asc': sortOption = { name: 1 }; break;
    case 'name_desc': sortOption = { name: -1 }; break;
    case 'active_first': sortOption = { isBlocked: 1, createdAt: -1 }; break;
    case 'blocked_first': sortOption = { isBlocked: -1, createdAt: -1 }; break;
  }

  const skip = (page - 1) * limit;

  // const users = await User.find(filter)
  //   .sort(sortOption)
  //   .skip(skip)
  //   .limit(limit);

const users = await User.find(filter)
  .collation({ locale: 'en', strength: 2 })
  .sort(sortOption)
  .skip(skip)
  .limit(limit);

  const total = await User.countDocuments(filter);

  return {
    users,
    total,
    totalPages: Math.ceil(total / limit)
  };
};

exports.getUserStats = async () => {
  const [totalUsers, blockedUsers, newUsersToday] = await Promise.all([
    User.countDocuments({ role: 'user' }),
    User.countDocuments({ role: 'user', isBlocked: true }),
    User.countDocuments({
      role: 'user',
      createdAt: {
        $gte: new Date(new Date().setHours(0, 0, 0, 0))
      }
    })
  ]);

  return {
    totalUsers,
    activeUsers: totalUsers - blockedUsers,
    blockedUsers,
    newUsersToday
  };
};

exports.blockUser = async (userId, db) => {
  const user = await User.findById(userId);
  if (!user) {
    throw new AppError('User not found', 404);
  }

  user.isBlocked = true;
  await user.save();

  // Destroy user's active sessions using a structured query (works with connect-mongo)
  if (db && db.collection) {
    try {
      const sessionsColl = db.collection('sessions');
      // connect-mongo stores session data as a JSON string in the 'session' field
      // We use a regex that matches the userId within the session JSON
      await sessionsColl.deleteMany({
        session: { $regex: `"userId":"${userId}"` }
      });
    } catch (err) {
      console.error('Error destroying sessions for blocked user:', err);
    }
  }

  return user;
};

exports.unblockUser = async (userId) => {
  const user = await User.findById(userId);
  if (!user) {
    throw new AppError('User not found', 404);
  }

  user.isBlocked = false;
  await user.save();
  return user;
};

exports.findAdminByEmail = async (email) => {
  return await User.findOne({ email, role: 'admin' });
};

exports.resetAdminPassword = async (email, newPassword) => {
  const admin = await User.findOne({ email, role: 'admin' });
  if (!admin) {
    throw new AppError('Admin not found', 404);
  }
  admin.password = newPassword;
  await admin.save();
  return admin;
};

exports.updateUser = async (userId, data) => {
  const user = await User.findById(userId);
  if (!user) {
    throw new AppError('User not found', 404);
  }
  Object.assign(user, data);
  await user.save();
  return user;
};

exports.deleteUser = async (userId) => {
  const user = await User.findById(userId);
  if (!user) {
    throw new AppError('User not found', 404);
  }
  await User.findByIdAndDelete(userId);
};
