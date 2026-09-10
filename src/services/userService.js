const User = require('../models/User');

/**
 * Find user by ID
 * @param {string} id 
 * @returns {Promise<Object>}
 */
exports.findById = async (id) => {
  return await User.findById(id);
};

/**
 * Find user by email
 * @param {string} email 
 * @returns {Promise<Object>}
 */
exports.findByEmail = async (email) => {
  return await User.findOne({ email });
};

/**
 * Find user by Google ID
 * @param {string} googleId 
 * @returns {Promise<Object>}
 */
exports.findByGoogleId = async (googleId) => {
  return await User.findOne({ googleId });
};

/**
 * Update user by ID
 * @param {string} id 
 * @param {Object} data 
 * @returns {Promise<Object>}
 */
exports.updateById = async (id, data) => {
  return await User.findByIdAndUpdate(id, data, { returnDocument: 'after', runValidators: true });
};

/**
 * Check if a user is blocked
 * @param {string} id 
 * @returns {Promise<boolean>}
 */
exports.isBlocked = async (id) => {
  const user = await User.findById(id).select('isBlocked');
  return user ? user.isBlocked : false;
};

/**
 * Create a new user
 * @param {Object} data 
 * @returns {Promise<Object>}
 */
exports.createUser = async (data) => {
  const user = new User(data);
  return await user.save();
};
