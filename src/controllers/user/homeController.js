import Product from '../../models/Product.js';
import Category from '../../models/Category.js';
import Wishlist from '../../models/Wishlist.js';

export const getHomePage = async (req, res, next) => {
  try {
    const categories = await Category.find({ isDeleted: false }).sort({ createdAt: -1 }).lean();

    const featuredProducts = await Product.find()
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
        wishlistProductIds = wishlist.products.map((pId) => pId.toString());
      }
    }

    // Find featured white gown for hero section
    const heroProduct = await Product.findOne({
      $or: [{ name: /ivory/i }, { name: /gown/i }, { name: /bridal/i }],
      isDeleted: false,
      isListed: true,
    }).populate('category');

    res.render('user/home', {
      title: 'Livora - Luxury Bridal E-Commerce',
      featuredProducts,
      heroProduct,
      categories,
      wishlistProductIds,
      user: res.locals.user || null,
    });
  } catch (err) {
    next(err);
  }
};
