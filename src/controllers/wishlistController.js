const Wishlist = require('../models/Wishlist');
const Product = require('../models/Product');
const Category = require('../models/Category');
const mongoose = require('mongoose');

// GET /wishlist
exports.getWishlist = async (req, res) => {
  try {
    const userId = req.user._id;

    const activeCategories = await Category.find({ isDeleted: false, isListed: true }).select('_id');
    const activeCategoryIds = activeCategories.map((c) => c._id.toString());

    let wishlist = await Wishlist.findOne({ user: userId }).populate({
      path: 'products',
      populate: { path: 'category' }
    });

    if (!wishlist) {
      wishlist = new Wishlist({ user: userId, products: [] });
      await wishlist.save();
    }

    // Filter active products only
    const activeProducts = wishlist.products.filter(
      (product) =>
        product &&
        !product.isDeleted &&
        product.isListed &&
        product.category &&
        activeCategoryIds.includes(product.category._id.toString())
    );

    res.render('user/wishlist', {
      title: 'My Wishlist - Livora Bridal',
      products: activeProducts,
      user: res.locals.user
    });
  } catch (err) {
    console.error('Error loading wishlist:', err);
    req.session.error_msg = 'Failed to load wishlist.';
    res.redirect('/home');
  }
};

// POST /wishlist/toggle
exports.toggleWishlist = async (req, res) => {
  try {
    const userId = req.user._id;
    const { productId } = req.body;

    if (!mongoose.Types.ObjectId.isValid(productId)) {
      if (req.xhr || req.headers.accept?.includes('application/json')) {
        return res.status(400).json({ success: false, message: 'Invalid product.' });
      }
      req.session.error_msg = 'Invalid product.';
      return res.redirect('/shop');
    }

    const product = await Product.findById(productId);
    if (!product || product.isDeleted || !product.isListed) {
      if (req.xhr || req.headers.accept?.includes('application/json')) {
        return res.status(400).json({ success: false, message: 'Product is unavailable.' });
      }
      req.session.error_msg = 'Product is unavailable.';
      return res.redirect('/shop');
    }

    let wishlist = await Wishlist.findOne({ user: userId });
    if (!wishlist) {
      wishlist = new Wishlist({ user: userId, products: [] });
    }

    const index = wishlist.products.findIndex(
      (pId) => pId.toString() === productId
    );

    let action = '';
    if (index > -1) {
      wishlist.products.splice(index, 1);
      action = 'removed';
    } else {
      wishlist.products.push(productId);
      action = 'added';
    }

    await wishlist.save();

    if (req.xhr || req.headers.accept?.includes('application/json')) {
      return res.json({
        success: true,
        action,
        message:
          action === 'added'
            ? 'Added to your wishlist!'
            : 'Removed from your wishlist.'
      });
    }

    req.session.success_msg =
      action === 'added' ? 'Added to wishlist!' : 'Removed from wishlist.';
    res.redirect('back');
  } catch (err) {
    console.error('Error toggling wishlist:', err);
    if (req.xhr || req.headers.accept?.includes('application/json')) {
      return res.status(500).json({ success: false, message: 'Server error.' });
    }
    req.session.error_msg = 'Failed to update wishlist.';
    res.redirect('/shop');
  }
};

// POST /wishlist/remove
exports.removeFromWishlist = async (req, res) => {
  try {
    const userId = req.user._id;
    const { productId } = req.body;

    if (!mongoose.Types.ObjectId.isValid(productId)) {
      if (req.xhr || req.headers.accept?.includes('application/json')) {
        return res.status(400).json({ success: false, message: 'Invalid product.' });
      }
      req.session.error_msg = 'Invalid product.';
      return res.redirect('/wishlist');
    }

    await Wishlist.updateOne(
      { user: userId },
      { $pull: { products: productId } }
    );

    if (req.xhr || req.headers.accept?.includes('application/json')) {
      return res.json({ success: true, message: 'Item removed from wishlist.' });
    }

    req.session.success_msg = 'Item removed from wishlist.';
    res.redirect('/wishlist');
  } catch (err) {
    console.error('Error removing from wishlist:', err);
    if (req.xhr || req.headers.accept?.includes('application/json')) {
      return res.status(500).json({ success: false, message: 'Failed to remove item.' });
    }
    req.session.error_msg = 'Failed to remove item.';
    res.redirect('/wishlist');
  }
};
