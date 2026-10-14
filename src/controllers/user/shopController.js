import Product from '../../models/Product.js';
import Category from '../../models/Category.js';
import Coupon from '../../models/Coupon.js';
import Wishlist from '../../models/Wishlist.js';
import mongoose from 'mongoose';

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
export const getShopPage = async (req, res) => {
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
    } else if (req.query.category) {
      selectedCategories = Array.isArray(req.query.category)
        ? req.query.category
        : [req.query.category];
    }

    // Active & listed categories only for filter options
    const activeCategories = await Category.find({
      isDeleted: false,
      isListed: true,
    }).sort({ name: 1 });

    const activeCategoryIds = activeCategories.map((c) => c._id.toString());

    // Filter query base for user-side shop page
    const query = {};

    // Category Filter
    if (selectedCategories.length > 0) {
      query.category = { $in: selectedCategories };
    }

    // Price Filter using effective selling price (offerPrice when valid offer exists, else price)
    // Applied consistently to both product-level offers and variant offer prices
    if (minPrice !== null || maxPrice !== null) {
      const validMin = minPrice !== null && !isNaN(minPrice);
      const validMax = maxPrice !== null && !isNaN(maxPrice);
      if (validMin || validMax) {
        const prodCond = {
          $let: {
            vars: {
              effPrice: {
                $cond: {
                  if: {
                    $and: [
                      { $gt: ['$offerPrice', 0] },
                      { $lt: ['$offerPrice', '$price'] },
                    ],
                  },
                  then: '$offerPrice',
                  else: '$price',
                },
              },
            },
            in: {
              $and: [
                validMin ? { $gte: ['$$effPrice', minPrice] } : { $literal: true },
                validMax ? { $lte: ['$$effPrice', maxPrice] } : { $literal: true },
              ],
            },
          },
        };

        const variantCond = {
          $anyElementTrue: {
            $map: {
              input: {
                $concatArrays: [
                  { $ifNull: ['$variantRows', []] },
                  { $ifNull: ['$variantStocks', []] },
                ],
              },
              as: 'v',
              in: {
                $let: {
                  vars: {
                    vEffPrice: {
                      $cond: {
                        if: {
                          $and: [
                            { $gt: ['$$v.offerPrice', 0] },
                            { $lt: ['$$v.offerPrice', '$$v.price'] },
                          ],
                        },
                        then: '$$v.offerPrice',
                        else: '$$v.price',
                      },
                    },
                  },
                  in: {
                    $and: [
                      { $ne: ['$$v.status', 'Disabled'] },
                      validMin ? { $gte: ['$$vEffPrice', minPrice] } : { $literal: true },
                      validMax ? { $lte: ['$$vEffPrice', maxPrice] } : { $literal: true },
                    ],
                  },
                },
              },
            },
          },
        };

        query.$and = query.$and || [];
        query.$and.push({
          $expr: {
            $or: [prodCond, variantCond],
          },
        });
      }
    }

    // Search Filter (Product Name, Brand, or Category Name)
    if (search) {
      const searchRegex = new RegExp(escapeRegex(search), 'i');

      const allCategories = await Category.find().select('_id name');
      const matchingCategoryIds = allCategories
        .filter((cat) => searchRegex.test(cat.name))
        .map((cat) => cat._id);

      query.$and = query.$and || [];
      query.$and.push({
        $or: [
          { name: searchRegex },
          { brand: searchRegex },
          { category: { $in: matchingCategoryIds } },
        ],
      });
    }

    const totalProducts = await Product.countDocuments(query);
    const totalPages = Math.ceil(totalProducts / limit) || 1;

    const products = await Product.find(query)
      .populate('category', 'name isDeleted isListed')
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
        wishlistProductIds,
      });
    }

    const isCollections = req.path.startsWith('/collections');
    const pageTitle = isCollections
      ? 'Bridal Collections - Livora'
      : 'Shop Luxury Bridal Couture - Livora';
    const currentPath = isCollections ? '/collections' : '/shop';

    res.render('user/shop', {
      title: pageTitle,
      path: currentPath,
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
      user: res.locals.user || null,
    });
  } catch (err) {
    console.error('Error fetching shop page:', err);
    req.session.error_msg = 'Unable to load shop products. Please try again later.';
    res.redirect('/home');
  }
};

// GET /collections
export const getCollectionsPage = async (req, res) => {
  try {
    const categories = await Category.find({
      isDeleted: false,
      isListed: true,
    })
      .sort({ name: 1 })
      .lean();

    // Attach product count and display image for each category
    const collections = await Promise.all(
      categories.map(async (cat) => {
        const productCount = await Product.countDocuments({
          category: cat._id,
          isDeleted: false,
          isListed: true,
        });

        const sampleProduct = await Product.findOne({
          category: cat._id,
          isDeleted: false,
          isListed: true,
        }).select('images');

        const displayImage = cat.image || sampleProduct?.images?.[0]?.url || '';

        return {
          ...cat,
          productCount,
          displayImage,
        };
      })
    );

    res.render('user/collections', {
      title: 'Bridal & Couture Collections - Livora',
      path: '/collections',
      collections,
      user: res.locals.user || null,
    });
  } catch (err) {
    console.error('Error loading collections page:', err);
    req.session.error_msg = 'Unable to load collections. Please try again later.';
    res.redirect('/home');
  }
};

// GET /support
export const getSupportPage = async (req, res) => {
  try {
    const supportEmail = 'livoraadmin@gmail.com';

    res.render('user/support', {
      title: 'Client Support & Care - Livora',
      path: '/support',
      supportEmail,
      user: res.locals.user || null,
    });
  } catch (err) {
    console.error('Error loading support page:', err);
    res.redirect('/home');
  }
};

// GET /shop/product/:id
export const getProductDetails = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      req.session.error_msg = 'This product is currently unavailable.';
      return res.redirect('/shop');
    }

    const product = await Product.findById(id).populate('category');

    if (!product) {
      req.session.error_msg = 'This product is currently unavailable.';
      return res.redirect('/shop');
    }

    // Exact boolean availability check
    const isUnavailable =
      product.isDeleted === true ||
      product.isListed === false ||
      (product.category &&
        (product.category.isDeleted === true || product.category.isListed === false));

    // Self-healing check: populate variantStocks if empty
    if (!product.variantStocks || product.variantStocks.length === 0) {
      await product.save();
    }

    // Calculate discount percentage
    let discountPercentage = 0;
    if (product.offerPrice > 0 && product.price > 0 && product.offerPrice < product.price) {
      discountPercentage = Math.round(((product.price - product.offerPrice) / product.price) * 100);
    }

    // Related Products (Same category or same brand, limit 6)
    const relatedProducts = await Product.find({
      _id: { $ne: product._id },
      $or: [{ category: product.category?._id }, { brand: product.brand }],
    })
      .populate('category', 'name')
      .limit(6);

    // Active Coupons applicable to this product
    const now = new Date();
    const productPrice = product.offerPrice > 0 ? product.offerPrice : product.price;
    const allCoupons = await Coupon.find({
      isListed: true,
      isDeleted: false,
      startDate: { $lte: now },
      $or: [{ expiryDate: null }, { expiryDate: { $gte: now } }],
    }).sort({ discountAmount: -1 });

    const coupons = allCoupons
      .filter((c) => {
        if (c.status !== 'Active') return false;
        if (c.usageLimit !== null && c.usageLimit !== undefined && c.usedCount >= c.usageLimit)
          return false;
        if (c.minPurchase && productPrice > 0 && c.minPurchase > productPrice) return false;
        return true;
      })
      .slice(0, 2);

    // Check wishlist state
    let wishlistedVariants = [];
    let isInWishlist = false;
    if (res.locals.user) {
      const wishlist = await Wishlist.findOne({ user: res.locals.user._id });
      if (wishlist) {
        if (Array.isArray(wishlist.items) && wishlist.items.length > 0) {
          wishlistedVariants = wishlist.items
            .filter((item) => (item.product?._id || item.product)?.toString() === product._id.toString())
            .map((item) => ({
              id: item._id?.toString(),
              color: (item.color || '').trim(),
              size: (item.size || '').trim(),
              fabric: (item.fabric || '').trim(),
            }));
          isInWishlist = wishlistedVariants.length > 0;
        } else if (
          Array.isArray(wishlist.products) &&
          wishlist.products.some((p) => (p?._id || p)?.toString() === product._id.toString())
        ) {
          isInWishlist = true;
          wishlistedVariants = [{ color: '', size: '', fabric: '' }];
        }
      }
    }

    res.render('user/product-details', {
      title: `${product.name} - Livora Bridal`,
      product,
      isUnavailable,
      discountPercentage,
      relatedProducts,
      coupons,
      wishlistedVariants,
      isInWishlist,
      user: res.locals.user || null,
    });
  } catch (err) {
    console.error('Error fetching product details:', err);
    req.session.error_msg = 'This product is currently unavailable.';
    res.redirect('/shop');
  }
};
