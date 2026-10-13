import Wishlist from '../../models/Wishlist.js';
import Product from '../../models/Product.js';
import Category from '../../models/Category.js';
import mongoose from 'mongoose';

// GET /wishlist
export const getWishlist = async (req, res) => {
  try {
    const userId = req.user._id;

    let wishlist = await Wishlist.findOne({ user: userId })
      .populate({
        path: 'items.product',
        populate: { path: 'category' },
      })
      .populate({
        path: 'products',
        populate: { path: 'category' },
      });

    if (!wishlist) {
      wishlist = new Wishlist({ user: userId, items: [], products: [] });
      await wishlist.save();
    }

    let productsInWishlist = [];

    if (Array.isArray(wishlist.items) && wishlist.items.length > 0) {
      productsInWishlist = wishlist.items
        .filter((item) => item.product !== null && item.product !== undefined && !item.product.isDeleted && item.product.isListed !== false)
        .map((item) => {
          const prodObj = item.product.toObject ? item.product.toObject() : item.product;
          return {
            ...prodObj,
            wishlistItemId: item._id.toString(),
            selectedColor: (item.color || '').trim(),
            selectedSize: (item.size || '').trim(),
            selectedFabric: (item.fabric || '').trim(),
          };
        });
    } else if (Array.isArray(wishlist.products)) {
      productsInWishlist = wishlist.products
        .filter((product) => product !== null && product !== undefined && !product.isDeleted && product.isListed !== false)
        .map((prod) => {
          const prodObj = prod.toObject ? prod.toObject() : prod;
          return {
            ...prodObj,
            wishlistItemId: prodObj._id.toString(),
            selectedColor: '',
            selectedSize: '',
            selectedFabric: '',
          };
        });
    }

    res.locals.wishlistCount = productsInWishlist.length;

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
    const { productId, color, size, fabric } = req.body;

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

    const normColor = (color || '').trim();
    const normSize = (size || '').trim();
    const normFabric = (fabric || '').trim();

    let wishlist = await Wishlist.findOne({ user: userId });
    if (!wishlist) {
      wishlist = new Wishlist({ user: userId, items: [], products: [] });
    }
    if (!Array.isArray(wishlist.items)) wishlist.items = [];
    if (!Array.isArray(wishlist.products)) wishlist.products = [];

    // Derive variant options
    const activeVariantStocks = (product.variantStocks || []).filter((v) => v.status !== 'Disabled');
    const derivedColors =
      product.colors && product.colors.length > 0
        ? product.colors
        : [...new Set(activeVariantStocks.map((v) => v.color).filter(Boolean))];
    const derivedSizes =
      product.sizes && product.sizes.length > 0
        ? product.sizes
        : [...new Set(activeVariantStocks.map((v) => v.size).filter(Boolean))];
    const derivedFabrics =
      product.fabrics && product.fabrics.length > 0
        ? product.fabrics
        : [...new Set(activeVariantStocks.map((v) => v.fabric).filter(Boolean))];

    const hasColors = derivedColors.length > 0;
    const hasSizes = derivedSizes.length > 0;
    const hasFabrics = derivedFabrics.length > 0;

    // Check if this specific variant combination is in wishlist.items
    const existingIndex = wishlist.items.findIndex((item) => {
      const matchProd = (item.product?._id || item.product)?.toString() === productId.toString();
      if (!matchProd) return false;
      const matchCol = !hasColors || (item.color || '').trim().toLowerCase() === normColor.toLowerCase();
      const matchSz = !hasSizes || (item.size || '').trim().toLowerCase() === normSize.toLowerCase();
      const matchFab = !hasFabrics || (item.fabric || '').trim().toLowerCase() === normFabric.toLowerCase();
      return matchCol && matchSz && matchFab;
    });

    let action = '';
    if (existingIndex > -1) {
      // Variant already in wishlist -> remove ONLY this variant
      wishlist.items.splice(existingIndex, 1);
      action = 'removed';

      // If no other variant of this product is in wishlist.items, remove productId from wishlist.products
      const hasOtherVariant = wishlist.items.some(
        (item) => (item.product?._id || item.product)?.toString() === productId.toString()
      );
      if (!hasOtherVariant) {
        wishlist.products = wishlist.products.filter(
          (p) => (p?._id || p)?.toString() !== productId.toString()
        );
      }
      if (wishlist.items.length === 0) {
        wishlist.products = [];
      }
    } else {
      // Validate variant selection if product has variants
      if (hasColors && !normColor) {
        const msg = 'Please select a color before adding to wishlist.';
        if (req.xhr || req.headers.accept?.includes('application/json')) {
          return res.status(400).json({ success: false, message: msg, field: 'color' });
        }
        req.session.error_msg = msg;
        return res.redirect(`/shop/product/${productId}`);
      }

      if (hasSizes && !normSize) {
        const msg = 'Please select a size before adding to wishlist.';
        if (req.xhr || req.headers.accept?.includes('application/json')) {
          return res.status(400).json({ success: false, message: msg, field: 'size' });
        }
        req.session.error_msg = msg;
        return res.redirect(`/shop/product/${productId}`);
      }

      if (hasFabrics && !normFabric) {
        const msg = 'Please select a fabric before adding to wishlist.';
        if (req.xhr || req.headers.accept?.includes('application/json')) {
          return res.status(400).json({ success: false, message: msg, field: 'fabric' });
        }
        req.session.error_msg = msg;
        return res.redirect(`/shop/product/${productId}`);
      }

      if ((hasColors || hasSizes || hasFabrics) && product.variantStocks && product.variantStocks.length > 0) {
        const match = product.variantStocks.find(
          (v) =>
            (!hasColors || (v.color || '').trim().toLowerCase() === normColor.toLowerCase()) &&
            (!hasSizes || (v.size || '').trim().toLowerCase() === normSize.toLowerCase()) &&
            (!hasFabrics || (v.fabric || '').trim().toLowerCase() === normFabric.toLowerCase())
        );

        if (!match) {
          const msg = 'Selected variant combination does not exist.';
          if (req.xhr || req.headers.accept?.includes('application/json')) {
            return res.status(400).json({ success: false, message: msg });
          }
          req.session.error_msg = msg;
          return res.redirect(`/shop/product/${productId}`);
        }

        if (match.status === 'Disabled') {
          const msg = 'Selected variant is currently unavailable.';
          if (req.xhr || req.headers.accept?.includes('application/json')) {
            return res.status(400).json({ success: false, message: msg });
          }
          req.session.error_msg = msg;
          return res.redirect(`/shop/product/${productId}`);
        }
      }

      // Add variant to wishlist.items
      wishlist.items.push({
        product: product._id,
        color: normColor,
        size: normSize,
        fabric: normFabric,
      });

      // Keep wishlist.products in sync
      if (!wishlist.products.some((p) => (p?._id || p)?.toString() === productId.toString())) {
        wishlist.products.push(product._id);
      }
      action = 'added';
    }

    await wishlist.save();

    const wishlistCount = Array.isArray(wishlist.items)
      ? wishlist.items.filter((item) => item.product).length
      : 0;

    if (req.xhr || req.headers.accept?.includes('application/json')) {
      return res.json({
        success: true,
        action,
        message: action === 'added' ? 'Added to your wishlist!' : 'Removed from your wishlist.',
        wishlistCount,
        variant: { color: normColor, size: normSize, fabric: normFabric },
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
    const { productId, wishlistItemId, color, size, fabric } = req.body;

    const wishlist = await Wishlist.findOne({ user: userId });
    if (!wishlist) {
      if (req.xhr || req.headers.accept?.includes('application/json')) {
        return res.json({ success: true, message: 'Item removed from wishlist.', wishlistCount: 0 });
      }
      return res.redirect('/wishlist');
    }

    if (!Array.isArray(wishlist.items)) wishlist.items = [];
    if (!Array.isArray(wishlist.products)) wishlist.products = [];

    let removed = false;

    // 1. If wishlistItemId provided, remove by exact item ID
    if (wishlistItemId && mongoose.Types.ObjectId.isValid(wishlistItemId)) {
      const idx = wishlist.items.findIndex((item) => item._id.toString() === wishlistItemId.toString());
      if (idx > -1) {
        const itemProdId = (wishlist.items[idx].product?._id || wishlist.items[idx].product)?.toString();
        wishlist.items.splice(idx, 1);
        removed = true;
        if (itemProdId && !wishlist.items.some((i) => (i.product?._id || i.product)?.toString() === itemProdId)) {
          wishlist.products = wishlist.products.filter((p) => (p?._id || p)?.toString() !== itemProdId);
        }
      }
    }

    // 2. If not removed yet and productId provided, remove matching variant
    if (!removed && productId && mongoose.Types.ObjectId.isValid(productId)) {
      const normColor = (color || '').trim().toLowerCase();
      const normSize = (size || '').trim().toLowerCase();
      const normFabric = (fabric || '').trim().toLowerCase();

      const idx = wishlist.items.findIndex((item) => {
        const pMatch = (item.product?._id || item.product)?.toString() === productId.toString();
        if (!pMatch) return false;
        if (normColor || normSize || normFabric) {
          return (
            (!normColor || (item.color || '').trim().toLowerCase() === normColor) &&
            (!normSize || (item.size || '').trim().toLowerCase() === normSize) &&
            (!normFabric || (item.fabric || '').trim().toLowerCase() === normFabric)
          );
        }
        return true;
      });

      if (idx > -1) {
        wishlist.items.splice(idx, 1);
        removed = true;
      }

      const hasOther = wishlist.items.some((i) => (i.product?._id || i.product)?.toString() === productId.toString());
      if (!hasOther) {
        wishlist.products = wishlist.products.filter((p) => (p?._id || p)?.toString() !== productId.toString());
      }
      if (wishlist.items.length === 0) {
        wishlist.products = [];
      }
    }

    await wishlist.save();

    const wishlistCount = Array.isArray(wishlist.items)
      ? wishlist.items.filter((item) => item.product).length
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
