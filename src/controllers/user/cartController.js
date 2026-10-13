import Cart from '../../models/Cart.js';
import Product from '../../models/Product.js';
import Wishlist from '../../models/Wishlist.js';
import mongoose from 'mongoose';

// Helper to get variant stock for a specific cart item
function getVariantStock(product, item) {
  if (!product) return 0;
  const itemColor = (item.color || '').trim();
  const itemSize = (item.size || '').trim();
  const itemFabric = (item.fabric || '').trim();

  if (product.variantRows && product.variantRows.length > 0) {
    const match = product.variantRows.find(
      (v) =>
        (v.color || '').trim() === itemColor &&
        (v.size || '').trim() === itemSize &&
        (v.fabric || '').trim() === itemFabric
    );
    if (match) return match.stock;
  }
  if (product.variantStocks && product.variantStocks.length > 0) {
    const match = product.variantStocks.find(
      (v) =>
        (v.color || '').trim() === itemColor &&
        (v.size || '').trim() === itemSize &&
        (v.fabric || '').trim() === itemFabric
    );
    if (match) return match.stock;
  }
  return typeof product.stock === 'number' ? product.stock : 0;
}

function getVariantPrice(product, item) {
  if (!product) return { price: 0, offerPrice: 0 };
  const itemColor = (item.color || '').trim().toLowerCase();
  const itemSize = (item.size || '').trim().toLowerCase();
  const itemFabric = (item.fabric || '').trim().toLowerCase();

  let match = null;
  if (product.variantRows && product.variantRows.length > 0) {
    match = product.variantRows.find(
      (v) =>
        (v.color || '').trim().toLowerCase() === itemColor &&
        (v.size || '').trim().toLowerCase() === itemSize &&
        (v.fabric || '').trim().toLowerCase() === itemFabric
    );
  }
  if (!match && product.variantStocks && product.variantStocks.length > 0) {
    match = product.variantStocks.find(
      (v) =>
        (v.color || '').trim().toLowerCase() === itemColor &&
        (v.size || '').trim().toLowerCase() === itemSize &&
        (v.fabric || '').trim().toLowerCase() === itemFabric
    );
  }

  if (match && typeof match.price === 'number' && match.price > 0) {
    return {
      price: match.price,
      offerPrice: typeof match.offerPrice === 'number' ? match.offerPrice : 0,
    };
  }
  return {
    price: typeof product.price === 'number' ? product.price : 0,
    offerPrice: typeof product.offerPrice === 'number' ? product.offerPrice : 0,
  };
}

// Helper to calculate totals based on selected items
function calculateCartTotals(items) {
  let subtotal = 0;
  let productDiscount = 0;
  let hasUnavailable = false;
  let hasOutOfStock = false;
  let validItemsCount = 0;
  let selectedCount = 0;

  items.forEach((item) => {
    if (item.isSelected === false) return; // Skip unselected items from checkout totals

    selectedCount++;
    const product = item.product;
    if (
      !product ||
      product.isDeleted ||
      !product.isListed ||
      !product.category ||
      product.category.isDeleted ||
      !product.category.isListed
    ) {
      hasUnavailable = true;
      return;
    }

    const varStock = getVariantStock(product, item);
    if (varStock <= 0 || item.quantity > varStock) {
      hasOutOfStock = true;
    }

    validItemsCount += item.quantity;
    const variantPricing = getVariantPrice(product, item);
    const price = variantPricing.price;
    let offerPrice = price;

    if (variantPricing.offerPrice > 0 && variantPricing.offerPrice < price) {
      offerPrice = variantPricing.offerPrice;
    }

    const pOffer = product.productOffer || 0;
    const cOffer =
      product.category &&
      typeof product.category === 'object' &&
      !product.category.isDeleted &&
      product.category.isListed
        ? product.category.categoryOffer || 0
        : 0;
    const bestOffer = Math.max(pOffer, cOffer);
    if (bestOffer > 0) {
      const pctOfferPrice = Math.max(0, Math.round(price - (price * bestOffer) / 100));
      offerPrice = Math.min(offerPrice, pctOfferPrice);
    }

    subtotal += price * item.quantity;
    if (price > offerPrice) {
      productDiscount += (price - offerPrice) * item.quantity;
    }
  });

  const effectiveSubtotal = subtotal - productDiscount;
  const shipping = effectiveSubtotal > 0 && effectiveSubtotal < 5000 ? 150 : 0;
  const grandTotal = Math.max(0, effectiveSubtotal + shipping);

  return {
    subtotal,
    productDiscount,
    effectiveSubtotal,
    shipping,
    grandTotal,
    hasUnavailable,
    hasOutOfStock,
    selectedCount,
    canCheckout: !hasUnavailable && !hasOutOfStock && validItemsCount > 0 && selectedCount > 0,
  };
}

// Helper to get total cart item count
function getCartCount(cart) {
  if (!cart || !cart.items) return 0;
  return cart.items.reduce((sum, item) => sum + item.quantity, 0);
}

// GET /cart
export const getCart = async (req, res) => {
  try {
    const userId = req.user._id;

    let cart = await Cart.findOne({ user: userId }).populate({
      path: 'items.product',
      populate: { path: 'category' },
    });

    if (!cart) {
      cart = new Cart({ user: userId, items: [] });
      await cart.save();
    }

    // Auto-adjust quantities if stock decreased after adding
    let cartModified = false;
    cart.items.forEach((item) => {
      if (item.product && !item.product.isDeleted && item.product.isListed) {
        const varStock = getVariantStock(item.product, item);
        const maxLimit = Math.min(5, varStock);
        if (varStock > 0 && item.quantity > maxLimit) {
          item.quantity = maxLimit;
          cartModified = true;
        }
      }
    });

    if (cart.couponCode) {
      cart.couponCode = '';
      cart.couponDiscount = 0;
      cartModified = true;
    }

    if (cartModified) {
      await cart.save();
    }
    delete req.session.appliedCouponInSession;

    const totals = calculateCartTotals(cart.items);

    const error_msg = req.session.error_msg || null;
    delete req.session.error_msg;
    const success_msg = req.session.success_msg || null;
    delete req.session.success_msg;

    res.render('user/cart', {
      title: 'Shopping Cart - Livora',
      cart,
      totals,
      user: res.locals.user,
      error_msg,
      success_msg,
    });
  } catch (err) {
    console.error('Error loading cart:', err);
    req.session.error_msg = 'Unable to load your shopping cart. Please try again later.';
    res.redirect('/');
  }
};

// POST /cart/add
export const addToCart = async (req, res) => {
  try {
    const userId = req.user._id;
    const { productId, color, size, fabric } = req.body;
    const requestedQuantity = parseInt(req.body.quantity, 10) || 1;

    if (!mongoose.Types.ObjectId.isValid(productId)) {
      if (req.xhr || req.headers.accept?.includes('application/json')) {
        return res
          .status(400)
          .json({ success: false, message: 'This product is currently unavailable.' });
      }
      req.session.error_msg = 'This product is currently unavailable.';
      return res.redirect('/shop');
    }

    const product = await Product.findById(productId).populate('category');

    // Cart Validation: Do not allow deleted/unlisted products or categories
    if (
      !product ||
      product.isDeleted ||
      !product.isListed ||
      !product.category ||
      product.category.isDeleted ||
      !product.category.isListed
    ) {
      const msg = 'This product is currently unavailable.';
      if (req.xhr || req.headers.accept?.includes('application/json')) {
        return res.status(400).json({ success: false, message: msg });
      }
      req.session.error_msg = msg;
      return res.redirect('/shop');
    }

    // Validate variant selection if product has variants (using derived values)
    const derivedColors =
      product.colors && product.colors.length > 0
        ? product.colors
        : [...new Set((product.variantStocks || []).map((v) => v.color).filter(Boolean))];
    const derivedSizes =
      product.sizes && product.sizes.length > 0
        ? product.sizes
        : [...new Set((product.variantStocks || []).map((v) => v.size).filter(Boolean))];
    const derivedFabrics =
      product.fabrics && product.fabrics.length > 0
        ? product.fabrics
        : [...new Set((product.variantStocks || []).map((v) => v.fabric).filter(Boolean))];

    const hasColors = derivedColors.length > 0;
    const hasSizes = derivedSizes.length > 0;
    const hasFabrics = derivedFabrics.length > 0;

    if (hasColors && !color) {
      const msg = 'Please select a color.';
      if (req.xhr || req.headers.accept?.includes('application/json')) {
        return res.status(400).json({ success: false, message: msg, field: 'color' });
      }
      req.session.error_msg = msg;
      return res.redirect(`/shop/product/${productId}`);
    }

    if (hasSizes && !size) {
      const msg = 'Please select a size.';
      if (req.xhr || req.headers.accept?.includes('application/json')) {
        return res.status(400).json({ success: false, message: msg, field: 'size' });
      }
      req.session.error_msg = msg;
      return res.redirect(`/shop/product/${productId}`);
    }

    if (hasFabrics && !fabric) {
      const msg = 'Please select a fabric.';
      if (req.xhr || req.headers.accept?.includes('application/json')) {
        return res.status(400).json({ success: false, message: msg, field: 'fabric' });
      }
      req.session.error_msg = msg;
      return res.redirect(`/shop/product/${productId}`);
    }

    // Match by (productId, color, size, fabric) tuple
    const variantColor = color || '';
    const variantSize = size || '';
    const variantFabric = fabric || '';

    // Variant-wise stock check
    const finalStock = getVariantStock(product, {
      color: variantColor,
      size: variantSize,
      fabric: variantFabric,
    });

    if (finalStock <= 0) {
      const msg = 'Selected variant combination is out of stock.';
      if (req.xhr || req.headers.accept?.includes('application/json')) {
        return res.status(400).json({ success: false, message: msg });
      }
      req.session.error_msg = msg;
      return res.redirect(`/shop/product/${productId}`);
    }

    let cart = await Cart.findOne({ user: userId });
    if (!cart) {
      cart = new Cart({ user: userId, items: [] });
    }

    const existingIndex = cart.items.findIndex(
      (item) =>
        item.product.toString() === productId &&
        (item.color || '') === variantColor &&
        (item.size || '') === variantSize &&
        (item.fabric || '') === variantFabric
    );

    const maxLimit = Math.min(5, finalStock);

    if (existingIndex > -1) {
      const currentQty = cart.items[existingIndex].quantity;
      if (currentQty >= maxLimit) {
        const msg = `Maximum available quantity (${maxLimit}) reached for this product variant.`;
        if (req.xhr || req.headers.accept?.includes('application/json')) {
          return res.status(400).json({ success: false, message: msg });
        }
        req.session.error_msg = msg;
        return res.redirect('/cart');
      }

      if (currentQty + requestedQuantity > maxLimit) {
        const msg = `Cannot add requested quantity. Only ${maxLimit - currentQty} more available for this variant.`;
        if (req.xhr || req.headers.accept?.includes('application/json')) {
          return res.status(400).json({ success: false, message: msg });
        }
        req.session.error_msg = msg;
        return res.redirect('/cart');
      }

      const updatedQty = Math.min(currentQty + requestedQuantity, maxLimit);
      cart.items[existingIndex].quantity = updatedQty;
      cart.items[existingIndex].isSelected = true;
    } else {
      if (requestedQuantity > maxLimit) {
        const msg = `Requested quantity exceeds available variant stock of ${maxLimit}.`;
        if (req.xhr || req.headers.accept?.includes('application/json')) {
          return res.status(400).json({ success: false, message: msg });
        }
        req.session.error_msg = msg;
        return res.redirect(`/shop/product/${productId}`);
      }
      const initialQty = Math.min(requestedQuantity, maxLimit);
      cart.items.push({
        product: productId,
        quantity: initialQty,
        color: variantColor || undefined,
        size: variantSize || undefined,
        fabric: variantFabric || undefined,
        isSelected: true,
      });
    }

    await cart.save();

    // Wishlist Integration: Remove this specific variant from wishlist after adding to cart
    const normColor = (color || '').trim();
    const normSize = (size || '').trim();
    const normFabric = (fabric || '').trim();
    const userWishlist = await Wishlist.findOne({ user: userId });
    if (userWishlist) {
      if (Array.isArray(userWishlist.items) && userWishlist.items.length > 0) {
        userWishlist.items = userWishlist.items.filter((item) => {
          const matchProd = (item.product?._id || item.product)?.toString() === productId.toString();
          if (!matchProd) return true;
          const matchCol = !normColor || (item.color || '').trim().toLowerCase() === normColor.toLowerCase();
          const matchSz = !normSize || (item.size || '').trim().toLowerCase() === normSize.toLowerCase();
          const matchFab = !normFabric || (item.fabric || '').trim().toLowerCase() === normFabric.toLowerCase();
          return !(matchCol && matchSz && matchFab);
        });
        const hasOther = userWishlist.items.some(
          (item) => (item.product?._id || item.product)?.toString() === productId.toString()
        );
        if (!hasOther) {
          userWishlist.products = (userWishlist.products || []).filter(
            (p) => (p?._id || p)?.toString() !== productId.toString()
          );
        }
        if (userWishlist.items.length === 0) {
          userWishlist.products = [];
        }
        await userWishlist.save();
      } else {
        await Wishlist.updateOne({ user: userId }, { $pull: { products: productId } });
      }
    }

    const currentWishlistCount =
      userWishlist && Array.isArray(userWishlist.items)
        ? userWishlist.items.filter((i) => i.product).length
        : 0;

    const cartCount = getCartCount(cart);

    if (req.xhr || req.headers.accept?.includes('application/json')) {
      return res.json({
        success: true,
        message: 'Product added to your cart!',
        cartCount,
        wishlistCount: currentWishlistCount,
      });
    }

    req.session.success_msg = 'Product added to your cart successfully!';
    res.redirect('/cart');
  } catch (err) {
    console.error('Error adding to cart:', err);
    if (req.xhr || req.headers.accept?.includes('application/json')) {
      return res
        .status(500)
        .json({ success: false, message: 'Server error while adding to cart.' });
    }
    req.session.error_msg = 'Failed to add product to cart.';
    res.redirect('/shop');
  }
};

// POST /cart/update
export const updateQuantity = async (req, res) => {
  try {
    const userId = req.user._id;
    const { productId, action, quantity: setQty, itemId } = req.body;

    if (!mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({ success: false, message: 'Invalid product.' });
    }

    const product = await Product.findById(productId).populate('category');
    if (!product || product.isDeleted || !product.isListed) {
      return res.status(400).json({ success: false, message: 'Product is unavailable.' });
    }

    const cart = await Cart.findOne({ user: userId }).populate({
      path: 'items.product',
      populate: { path: 'category' },
    });

    if (!cart) {
      return res.status(404).json({ success: false, message: 'Cart not found.' });
    }

    // Find item by _id if available (variant-aware), otherwise fall back to productId
    let itemIndex = -1;
    if (itemId) {
      itemIndex = cart.items.findIndex((item) => item._id.toString() === itemId);
    } else {
      itemIndex = cart.items.findIndex((item) => item.product._id.toString() === productId);
    }

    if (itemIndex === -1) {
      return res.status(404).json({ success: false, message: 'Item not found in cart.' });
    }

    const targetItem = cart.items[itemIndex];
    const variantStock = getVariantStock(product, targetItem);
    let newQuantity = targetItem.quantity;
    const maxLimit = Math.min(5, variantStock);

    if (variantStock <= 0) {
      return res.status(400).json({
        success: false,
        message: 'This product variant is currently out of stock.',
        maxReached: true,
        newQuantity,
        maxLimit: 0,
      });
    }

    if (action === 'increment') {
      if (newQuantity >= maxLimit) {
        return res.status(400).json({
          success: false,
          message: `Maximum available quantity reached (${maxLimit}).`,
          maxReached: true,
          newQuantity,
          maxLimit,
        });
      }
      newQuantity += 1;
    } else if (action === 'decrement') {
      if (newQuantity <= 1) {
        return res.status(400).json({
          success: false,
          message: 'Quantity cannot be less than 1.',
        });
      }
      newQuantity -= 1;
    } else if (action === 'set' && setQty) {
      const parsedQty = parseInt(setQty, 10);
      if (isNaN(parsedQty) || parsedQty < 1) {
        return res.status(400).json({ success: false, message: 'Invalid quantity.' });
      }
      if (parsedQty > maxLimit) {
        return res.status(400).json({
          success: false,
          message: `Maximum available quantity is ${maxLimit}.`,
          maxReached: true,
          newQuantity: maxLimit,
          maxLimit,
        });
      }
      newQuantity = parsedQty;
    }

    cart.items[itemIndex].quantity = newQuantity;
    await cart.save();

    const totals = calculateCartTotals(cart.items);
    const variantPricing = getVariantPrice(product, targetItem);
    const basePrice = variantPricing.price;
    let finalUnitPrice = basePrice;
    if (variantPricing.offerPrice > 0 && variantPricing.offerPrice < basePrice) {
      finalUnitPrice = variantPricing.offerPrice;
    }
    const pOffer = product.productOffer || 0;
    const cOffer =
      product.category &&
      typeof product.category === 'object' &&
      !product.category.isDeleted &&
      product.category.isListed
        ? product.category.categoryOffer || 0
        : 0;
    const bestOffer = Math.max(pOffer, cOffer);
    if (bestOffer > 0) {
      const pctOfferPrice = Math.max(0, Math.round(basePrice - (basePrice * bestOffer) / 100));
      finalUnitPrice = Math.min(finalUnitPrice, pctOfferPrice);
    }
    const itemTotal = finalUnitPrice * newQuantity;
    const cartCount = getCartCount(cart);

    return res.json({
      success: true,
      message: 'Cart updated.',
      newQuantity,
      itemTotal,
      maxLimit,
      isMaxLimit: newQuantity >= maxLimit,
      isMinLimit: newQuantity <= 1,
      cartCount,
      totals,
    });
  } catch (err) {
    console.error('Error updating cart quantity:', err);
    return res.status(500).json({ success: false, message: 'Failed to update cart.' });
  }
};

// POST /cart/remove
export const removeFromCart = async (req, res) => {
  try {
    const userId = req.user._id;
    const { productId, itemId } = req.body;

    const hasValidProductId = productId && mongoose.Types.ObjectId.isValid(productId);
    const hasValidItemId = itemId && mongoose.Types.ObjectId.isValid(itemId);

    if (!hasValidProductId && !hasValidItemId) {
      if (req.xhr || req.headers.accept?.includes('application/json')) {
        return res
          .status(400)
          .json({ success: false, message: 'Invalid product or item selection.' });
      }
      req.session.error_msg = 'Invalid product or item selection.';
      return res.redirect('/cart');
    }

    const cart = await Cart.findOne({ user: userId });
    if (cart) {
      // Remove by item _id if available (variant-aware), otherwise fall back to productId
      if (itemId) {
        cart.items = cart.items.filter((item) => item._id.toString() !== itemId);
      } else {
        cart.items = cart.items.filter((item) => item.product.toString() !== productId);
      }
      await cart.save();
    }

    if (req.xhr || req.headers.accept?.includes('application/json')) {
      const updatedCart = await Cart.findOne({ user: userId }).populate({
        path: 'items.product',
        populate: { path: 'category' },
      });
      const totals = calculateCartTotals(updatedCart ? updatedCart.items : []);
      const cartCount = getCartCount(updatedCart);

      return res.json({
        success: true,
        message: 'Item removed from cart.',
        totals,
        cartCount,
      });
    }

    req.session.success_msg = 'Item removed from cart.';
    res.redirect('/cart');
  } catch (err) {
    console.error('Error removing item from cart:', err);
    if (req.xhr || req.headers.accept?.includes('application/json')) {
      return res.status(500).json({ success: false, message: 'Failed to remove item.' });
    }
    req.session.error_msg = 'Failed to remove item from cart.';
    res.redirect('/cart');
  }
};

// POST /cart/select-items
export const updateItemSelection = async (req, res) => {
  try {
    const userId = req.user._id;
    let { selectedItems } = req.body;

    let selectedIds = [];
    if (Array.isArray(selectedItems)) {
      selectedIds = selectedItems;
    } else if (typeof selectedItems === 'string' && selectedItems.trim().length > 0) {
      selectedIds = [selectedItems.trim()];
    }

    const cart = await Cart.findOne({ user: userId });
    if (!cart || !cart.items || cart.items.length === 0) {
      if (
        req.xhr ||
        req.headers['x-requested-with'] === 'XMLHttpRequest' ||
        req.headers.accept?.includes('application/json')
      ) {
        return res.status(400).json({ success: false, message: 'Your cart is empty.' });
      }
      req.session.error_msg = 'Your cart is empty.';
      return res.redirect('/cart');
    }

    // Update isSelected status for all items securely (comparing user's actual cart items)
    cart.items.forEach((item) => {
      const itemIdStr = item._id ? item._id.toString() : '';
      const prodIdStr = item.product ? item.product.toString() : '';
      item.isSelected = selectedIds.includes(itemIdStr) || selectedIds.includes(prodIdStr);
    });
    await cart.save();

    if (
      req.xhr ||
      req.headers['x-requested-with'] === 'XMLHttpRequest' ||
      req.headers.accept?.includes('application/json')
    ) {
      const updatedCart = await Cart.findOne({ user: userId }).populate({
        path: 'items.product',
        populate: { path: 'category' },
      });
      const totals = calculateCartTotals(updatedCart ? updatedCart.items : []);
      return res.json({
        success: true,
        message: 'Item selection updated.',
        totals,
      });
    }

    if (selectedIds.length === 0) {
      req.session.error_msg = 'Please select at least one item to continue.';
      return res.redirect('/cart');
    }

    res.redirect('/checkout');
  } catch (err) {
    console.error('Error updating item selection:', err);
    if (
      req.xhr ||
      req.headers['x-requested-with'] === 'XMLHttpRequest' ||
      req.headers.accept?.includes('application/json')
    ) {
      return res.status(500).json({ success: false, message: 'Failed to update selection.' });
    }
    req.session.error_msg = 'Failed to update selection. Please try again.';
    res.redirect('/cart');
  }
};

// POST /cart/buy-now
export const postBuyNow = async (req, res) => {
  try {
    const userId = req.user._id;
    const { productId, color, size, fabric } = req.body;
    const requestedQuantity = parseInt(req.body.quantity, 10) || 1;

    if (!mongoose.Types.ObjectId.isValid(productId)) {
      if (req.xhr || req.headers.accept?.includes('application/json')) {
        return res
          .status(400)
          .json({ success: false, message: 'This product is currently unavailable.' });
      }
      req.session.error_msg = 'This product is currently unavailable.';
      return res.redirect('/shop');
    }

    const product = await Product.findById(productId).populate('category');

    if (
      !product ||
      product.isDeleted ||
      !product.isListed ||
      !product.category ||
      product.category.isDeleted ||
      !product.category.isListed
    ) {
      const msg = 'This product is currently unavailable.';
      if (req.xhr || req.headers.accept?.includes('application/json')) {
        return res.status(400).json({ success: false, message: msg });
      }
      req.session.error_msg = msg;
      return res.redirect('/shop');
    }

    const derivedColors =
      product.colors && product.colors.length > 0
        ? product.colors
        : [...new Set((product.variantStocks || []).map((v) => v.color).filter(Boolean))];
    const derivedSizes =
      product.sizes && product.sizes.length > 0
        ? product.sizes
        : [...new Set((product.variantStocks || []).map((v) => v.size).filter(Boolean))];
    const derivedFabrics =
      product.fabrics && product.fabrics.length > 0
        ? product.fabrics
        : [...new Set((product.variantStocks || []).map((v) => v.fabric).filter(Boolean))];

    const hasColors = derivedColors.length > 0;
    const hasSizes = derivedSizes.length > 0;
    const hasFabrics = derivedFabrics.length > 0;

    if (hasColors && !color) {
      const msg = 'Please select a color.';
      if (req.xhr || req.headers.accept?.includes('application/json')) {
        return res.status(400).json({ success: false, message: msg, field: 'color' });
      }
      req.session.error_msg = msg;
      return res.redirect(`/shop/product/${productId}`);
    }

    if (hasSizes && !size) {
      const msg = 'Please select a size.';
      if (req.xhr || req.headers.accept?.includes('application/json')) {
        return res.status(400).json({ success: false, message: msg, field: 'size' });
      }
      req.session.error_msg = msg;
      return res.redirect(`/shop/product/${productId}`);
    }

    if (hasFabrics && !fabric) {
      const msg = 'Please select a fabric.';
      if (req.xhr || req.headers.accept?.includes('application/json')) {
        return res.status(400).json({ success: false, message: msg, field: 'fabric' });
      }
      req.session.error_msg = msg;
      return res.redirect(`/shop/product/${productId}`);
    }

    const variantColor = color || '';
    const variantSize = size || '';
    const variantFabric = fabric || '';

    const finalStock = getVariantStock(product, {
      color: variantColor,
      size: variantSize,
      fabric: variantFabric,
    });

    if (finalStock <= 0) {
      const msg = 'Selected variant combination is out of stock.';
      if (req.xhr || req.headers.accept?.includes('application/json')) {
        return res.status(400).json({ success: false, message: msg });
      }
      req.session.error_msg = msg;
      return res.redirect(`/shop/product/${productId}`);
    }

    let cart = await Cart.findOne({ user: userId });
    if (!cart) {
      cart = new Cart({ user: userId, items: [] });
    }

    // Unselect all other items in cart so Checkout targets this item only
    cart.items.forEach((item) => {
      item.isSelected = false;
    });

    const maxLimit = Math.min(5, finalStock);
    const initialQty = Math.min(requestedQuantity, maxLimit);

    const existingIndex = cart.items.findIndex(
      (item) =>
        item.product.toString() === productId &&
        (item.color || '') === variantColor &&
        (item.size || '') === variantSize &&
        (item.fabric || '') === variantFabric
    );

    if (existingIndex > -1) {
      cart.items[existingIndex].quantity = initialQty;
      cart.items[existingIndex].isSelected = true;
    } else {
      cart.items.push({
        product: productId,
        quantity: initialQty,
        color: variantColor || undefined,
        size: variantSize || undefined,
        fabric: variantFabric || undefined,
        isSelected: true,
      });
    }

    await cart.save();

    await Wishlist.updateOne({ user: userId }, { $pull: { products: productId } });

    if (req.xhr || req.headers.accept?.includes('application/json')) {
      return res.json({
        success: true,
        redirectUrl: '/checkout',
      });
    }

    res.redirect('/checkout');
  } catch (err) {
    console.error('Error processing Buy Now:', err);
    if (req.xhr || req.headers.accept?.includes('application/json')) {
      return res
        .status(500)
        .json({ success: false, message: 'Server error during Buy Now process.' });
    }
    req.session.error_msg = 'Failed to process Buy Now.';
    res.redirect('/shop');
  }
};
