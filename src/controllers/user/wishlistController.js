import Wishlist from '../../models/Wishlist.js';
import Product from '../../models/Product.js';
import Category from '../../models/Category.js';
import mongoose from 'mongoose';

// GET /wishlist
export const getWishlist = async (req, res) => {
  try {
    const userId = req.user._id;

    let wishlist = await Wishlist.findOne({ user: userId }).populate({
      path: 'products',
      populate: { path: 'category' },
    });

    if (!wishlist) {
      wishlist = new Wishlist({ user: userId, products: [] });
      await wishlist.save();
    }

    const productsInWishlist = wishlist.products.filter((product) => product !== null);

    res.render('user/wishlist', {
      title: 'My Wishlist - Livora Bridal',
      products: productsInWishlist,
      user: res.locals.user,
    });
  } catch (err) {
    console.error('Error loading wishlist:', err);
    req.session.error_msg = 'Failed to load wishlist.';
    res.redirect('/');
  }
};

// POST /wishlist/toggle
export const toggleWishlist = async (req, res) => {
  try {
    const userId = req.user._id;
    const { productId } = req.body;

    if (!mongoose.Types.ObjectId.isValid(productId)) {
      if (req.xhr || req.headers.accept?.includes('application/json')) {
        return res
          .status(400)
          .json({ success: false, message: 'This product is currently unavailable.' });
      }
      req.session.error_msg = 'This product is currently unavailable.';
      return res.redirect('/shop');
    }

    const product = await Product.findById(productId);
    if (!product || product.isDeleted || !product.isListed) {
      if (req.xhr || req.headers.accept?.includes('application/json')) {
        return res
          .status(400)
          .json({ success: false, message: 'This product is currently unavailable.' });
      }
      req.session.error_msg = 'This product is currently unavailable.';
      return res.redirect('/shop');
    }

    let wishlist = await Wishlist.findOne({ user: userId });
    if (!wishlist) {
      wishlist = new Wishlist({ user: userId, products: [] });
    }

    const index = wishlist.products.findIndex((pId) => pId.toString() === productId);

    let action = '';
    if (index > -1) {
      wishlist.products.splice(index, 1);
      action = 'removed';
    } else {
      wishlist.products.push(productId);
      action = 'added';
    }

    await wishlist.save();

    const wishlistCount = new Set(
      wishlist.products.map((pId) => (pId?._id || pId)?.toString()).filter(Boolean)
    ).size;

    if (req.xhr || req.headers.accept?.includes('application/json')) {
      return res.json({
        success: true,
        action,
        message: action === 'added' ? 'Added to your wishlist!' : 'Removed from your wishlist.',
        wishlistCount,
      });
    }

    req.session.success_msg = action === 'added' ? 'Added to wishlist!' : 'Removed from wishlist.';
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
export const removeFromWishlist = async (req, res) => {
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

    await Wishlist.updateOne({ user: userId }, { $pull: { products: productId } });

    const updatedWishlist = await Wishlist.findOne({ user: userId });
    const wishlistCount =
      updatedWishlist && Array.isArray(updatedWishlist.products)
        ? new Set(
            updatedWishlist.products.map((pId) => (pId?._id || pId)?.toString()).filter(Boolean)
          ).size
        : 0;

    if (req.xhr || req.headers.accept?.includes('application/json')) {
      return res.json({
        success: true,
        message: 'Item removed from wishlist.',
        wishlistCount,
      });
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
