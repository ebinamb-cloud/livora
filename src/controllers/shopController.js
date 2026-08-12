const Product = require('../models/Product');
const Category = require('../models/Category');
const Coupon = require('../models/Coupon');
const Wishlist = require('../models/Wishlist');
const mongoose = require('mongoose');

const escapeRegex = (string) => string.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');

function getSortObject(sortKey) {
  switch (sortKey) {
    case 'price_asc':
      return { price: 1, offerPrice: 1 };
    case 'price_desc':
      return { price: -1, offerPrice: -1 };
    case 'name_asc':
      return { name: 1 };
    case 'name_desc':
      return { name: -1 };
    case 'newest':
    default:
      return { createdAt: -1 };
  }
}

// GET /shop
exports.getShopPage = async (req, res) => {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = 12;
    const skip = (page - 1) * limit;

    const search = (req.query.search || '').trim();
    const sort = req.query.sort || 'newest';
    const minPrice = req.query.minPrice ? parseFloat(req.query.minPrice) : null;
    const maxPrice = req.query.maxPrice ? parseFloat(req.query.maxPrice) : null;

    let selectedCategories = [];
    if (req.query.categories) {
      selectedCategories = Array.isArray(req.query.categories)
        ? req.query.categories
        : [req.query.categories];
    }

    // Active & listed categories only
    const activeCategories = await Category.find({
      isDeleted: false,
      isListed: true
    }).sort({ name: 1 });

    const activeCategoryIds = activeCategories.map((c) => c._id.toString());

    // Filter query base: Product must be listed & un-deleted
    const query = {
      isDeleted: false,
      isListed: true,
      category: { $in: activeCategoryIds }
    };

    // Category Filter
    if (selectedCategories.length > 0) {
      const validCategoryIds = selectedCategories.filter((id) =>
        activeCategoryIds.includes(id)
      );
      if (validCategoryIds.length > 0) {
        query.category = { $in: validCategoryIds };
      } else {
        // If filter selected categories that are no longer valid, return empty result safely
        query.category = null;
      }
    }

    // Price Filter
    if (minPrice !== null || maxPrice !== null) {
      query.price = {};
      if (minPrice !== null && !isNaN(minPrice)) query.price.$gte = minPrice;
      if (maxPrice !== null && !isNaN(maxPrice)) query.price.$lte = maxPrice;
    }

    // Search Filter (Product Name, Brand, or Category Name)
    if (search) {
      const searchRegex = new RegExp(escapeRegex(search), 'i');

      const matchingCategoryIds = activeCategories
        .filter((cat) => searchRegex.test(cat.name))
        .map((cat) => cat._id);

      query.$and = query.$and || [];
      query.$and.push({
        $or: [
          { name: searchRegex },
          { brand: searchRegex },
          { category: { $in: matchingCategoryIds } }
        ]
      });
    }

    const totalProducts = await Product.countDocuments(query);
    const totalPages = Math.ceil(totalProducts / limit) || 1;

    const products = await Product.find(query)
      .populate('category', 'name')
      .sort(getSortObject(sort))
      .skip(skip)
      .limit(limit);

    // Self-healing check: populate variantStocks if empty
    for (const prod of products) {
      if (!prod.variantStocks || prod.variantStocks.length === 0) {
        await prod.save();
      }
    }



    // Wishlist items for user
    let wishlistProductIds = [];
    if (res.locals.user) {
      const wishlist = await Wishlist.findOne({ user: res.locals.user._id });
      if (wishlist) {
        wishlistProductIds = wishlist.products.map((pId) => pId.toString());
      }
    }

    const startItem = totalProducts > 0 ? skip + 1 : 0;
    const endItem = Math.min(skip + limit, totalProducts);

    if (
      req.xhr ||
      req.headers.accept?.includes('application/json') ||
      req.headers['x-requested-with'] === 'XMLHttpRequest'
    ) {
      return res.json({
        success: true,
        products,
        totalProducts,
        currentPage: page,
        totalPages,
        startItem,
        endItem,
        wishlistProductIds
      });
    }

    res.render('user/shop', {
      title: 'Shop Luxury Bridal Couture - Livora',
      products,
      categories: activeCategories,
      totalProducts,
      currentPage: page,
      totalPages,
      limit,
      startItem,
      endItem,
      search,
      sort,
      selectedCategories,
      minPrice: req.query.minPrice || '',
      maxPrice: req.query.maxPrice || '',
      wishlistProductIds,
      user: res.locals.user || null
    });
  } catch (err) {
    console.error('Error fetching shop page:', err);
    req.session.error_msg = 'Failed to load shop products.';
    res.redirect('/home');
  }
};

// GET /shop/product/:id
exports.getProductDetails = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      req.session.error_msg = 'This product is currently unavailable.';
      return res.redirect('/shop');
    }

    const product = await Product.findById(id).populate('category');

    // Visibility Check: Deleted, unlisted, or invalid category
    if (
      !product ||
      product.isDeleted ||
      !product.isListed ||
      !product.category ||
      product.category.isDeleted ||
      !product.category.isListed
    ) {
      req.session.error_msg = 'This product is currently unavailable.';
      return res.redirect('/shop');
    }

    // Self-healing check: populate variantStocks if empty
    if (!product.variantStocks || product.variantStocks.length === 0) {
      await product.save();
    }

    // Calculate discount percentage
    let discountPercentage = 0;
    if (
      product.offerPrice > 0 &&
      product.price > 0 &&
      product.offerPrice < product.price
    ) {
      discountPercentage = Math.round(
        ((product.price - product.offerPrice) / product.price) * 100
      );
    }

    // Active Category IDs for related products check
    const activeCategories = await Category.find({
      isDeleted: false,
      isListed: true
    }).select('_id');
    const activeCategoryIds = activeCategories.map((c) => c._id);

    // Related Products (Same category or same brand, active & listed, limit 4-8)
    const relatedProducts = await Product.find({
      _id: { $ne: product._id },
      isDeleted: false,
      isListed: true,
      category: { $in: activeCategoryIds },
      $or: [{ category: product.category._id }, { brand: product.brand }]
    })
      .populate('category', 'name')
      .limit(6);

    // Active Coupons
    let coupons = await Coupon.find({ isListed: true, isDeleted: false }).limit(
      2
    );

    if (!coupons || coupons.length === 0) {
      coupons = [
        {
          code: 'LIVORA1000',
          discountAmount: 1000,
          description: 'Save ₹1,000 on orders over ₹10,000'
        }
      ];
    }

    // Check wishlist state
    let isInWishlist = false;
    if (res.locals.user) {
      const wishlist = await Wishlist.findOne({
        user: res.locals.user._id,
        products: product._id
      });
      if (wishlist) isInWishlist = true;
    }

    res.render('user/product-details', {
      title: `${product.name} - Livora Bridal`,
      product,
      discountPercentage,
      relatedProducts,
      coupons,
      isInWishlist,
      user: res.locals.user || null
    });
  } catch (err) {
    console.error('Error fetching product details:', err);
    req.session.error_msg = 'This product is currently unavailable.';
    res.redirect('/shop');
  }
};
