const Product = require('../models/Product');
const Category = require('../models/Category');
const Wishlist = require('../models/Wishlist');

// GET /home - render the user home page with dynamic categories and featured products
exports.getHomePage = async (req, res, next) => {
  try {
    // Fetch active and listed categories for display
    // Fetch all categories that are not marked as deleted (ignore isListed to show every created category)
    const categories = await Category.find({ isDeleted: false }).sort({ createdAt: -1 }).lean();
    // Debug: log fetched categories count and ids
    console.log('HOME CATEGORIES:', categories.map(c => ({ id: c._id, name: c.name, image: c.image })));


    // Fetch 3 latest listed and un-deleted products for featured section
    const featuredProducts = await Product.find({ isDeleted: false, isListed: true })
      .populate('category')
      .sort({ createdAt: -1 })
      .limit(3);

    // Self‑healing: ensure variantStocks exist
    for (const prod of featuredProducts) {
      if (!prod.variantStocks || prod.variantStocks.length === 0) {
        await prod.save();
      }
    }

    // Wishlist items for the logged‑in user (if any)
    let wishlistProductIds = [];
    if (res.locals.user) {
      const wishlist = await Wishlist.findOne({ user: res.locals.user._id });
      if (wishlist) {
        wishlistProductIds = wishlist.products.map(pId => pId.toString());
      }
    }

    res.render('user/home', {
      title: 'Livora - Luxury Bridal E-Commerce',
      featuredProducts,
      categories,
      wishlistProductIds,
      user: res.locals.user || null
    });
  } catch (err) {
    next(err);
  }
};
