const Product = require('../models/Product');
const Category = require('../models/Category');
const { isAjaxRequest } = require('../utils/httpHelpers');
const path = require('path');
const fs = require('fs');

const escapeRegex = (string) => string.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');

// ── Sort helper ─────────────────────────────────────────────
function getSortObject(sortKey) {
  switch (sortKey) {
    case 'oldest':    return { createdAt: 1 };
    case 'name_asc':  return { name: 1 };
    case 'name_desc': return { name: -1 };
    case 'listed':    return { isListed: -1, createdAt: -1 };
    case 'unlisted':  return { isListed: 1, createdAt: -1 };
    case 'newest':
    default:          return { createdAt: -1 };
  }
}

// ── Normalize array body fields ──
function toArray(val) {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

// GET /admin/products
exports.getProducts = async (req, res) => {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = 5;
    const skip = (page - 1) * limit;
    const search = (req.query.search || '').trim();
    const sort = req.query.sort || 'newest';
    const showDeleted = req.query.showDeleted === 'true';

    const query = { isDeleted: showDeleted };

    if (search) {
      const searchRegex = new RegExp(escapeRegex(search), 'i');

      const matchingCategories = await Category.find({
        name: searchRegex,
        isDeleted: false
      }).select('_id');

      const categoryIds = matchingCategories.map((c) => c._id);

      query.$or = [
        { name: searchRegex },
        { brand: searchRegex },
        { category: { $in: categoryIds } }
      ];
    }

    const totalProducts = await Product.countDocuments(query);
    const totalPages = Math.ceil(totalProducts / limit) || 1;

    const products = await Product.find(query)
      .populate('category', 'name')
      .sort(getSortObject(sort))
      .skip(skip)
      .limit(limit);

    res.render('admin/products/index', {
      title: 'Product Management - Livora Admin',
      products,
      currentPage: page,
      totalPages,
      totalProducts,
      search,
      sort,
      showDeleted,
      limit,
      startIndex: skip,
      layout: 'layouts/admin-layout'
    });
  } catch (err) {
    console.error('Error fetching products:', err);
    req.session.error_msg = 'Failed to load products. Please try again.';
    res.redirect('/admin/dashboard');
  }
};

// GET /admin/products/add
exports.getAddProduct = async (req, res) => {
  try {
    const categories = await Category.find({ isDeleted: false, isListed: true }).sort({ name: 1 });
    res.render('admin/products/add', {
      title: 'Add New Product - Livora Admin',
      categories,
      layout: 'layouts/admin-layout'
    });
  } catch (err) {
    console.error('Error loading add product page:', err);
    req.session.error_msg = 'Failed to load category options.';
    res.redirect('/admin/products');
  }
};

// POST /admin/products/add
exports.postAddProduct = async (req, res) => {
  try {
    const { name, category, description, brand, price, offerPrice, stock, status } = req.body;

    let imagePaths = [];
    if (req.files && Array.isArray(req.files)) {
      imagePaths = req.files.map(file => '/uploads/products/' + file.filename);
    }

    if (imagePaths.length < 3) {
      req.session.error_msg = 'Please upload at least 3 product images.';
      req.session.oldInput = req.body;
      return res.redirect('/admin/products/add');
    }

    const newProduct = new Product({
      name: name.trim(),
      category,
      description: description.trim(),
      brand: brand ? brand.trim() : 'Livora',
      price: parseFloat(price),
      offerPrice: offerPrice ? parseFloat(offerPrice) : 0,
      stock: parseInt(stock, 10),
      images: imagePaths,
      colors: toArray(req.body['colors[]']),
      sizes: toArray(req.body['sizes[]']),
      fabrics: toArray(req.body['fabrics[]']),
      isListed: status === 'active',
      isDeleted: false
    });

    await newProduct.save();

    req.session.success_msg = `Product "${newProduct.name}" added successfully!`;
    res.redirect('/admin/products');
  } catch (err) {
    console.error('Error adding product:', err);
    req.session.error_msg = 'An error occurred while creating the product.';
    req.session.oldInput = req.body;
    res.redirect('/admin/products/add');
  }
};

// GET /admin/products/edit/:id
exports.getEditProduct = async (req, res) => {
  try {
    const product = await Product.findOne({ _id: req.params.id, isDeleted: false }).populate('category');
    if (!product) {
      req.session.error_msg = 'Product not found.';
      return res.redirect('/admin/products');
    }

    const categories = await Category.find({ isDeleted: false, isListed: true }).sort({ name: 1 });

    res.render('admin/products/edit', {
      title: 'Edit Product - Livora Admin',
      product,
      categories,
      layout: 'layouts/admin-layout'
    });
  } catch (err) {
    console.error('Error loading edit product page:', err);
    req.session.error_msg = 'Product not found.';
    res.redirect('/admin/products');
  }
};

// POST /admin/products/edit/:id
exports.postEditProduct = async (req, res) => {
  try {
    const product = await Product.findOne({ _id: req.params.id, isDeleted: false });
    if (!product) {
      req.session.error_msg = 'Product not found.';
      return res.redirect('/admin/products');
    }

    const { name, category, description, brand, price, offerPrice, stock, status } = req.body;

    let retainedImages = [];
    if (req.body.existingImages) {
      retainedImages = Array.isArray(req.body.existingImages)
        ? req.body.existingImages
        : [req.body.existingImages];
    }

    let newImagePaths = [];
    if (req.files && Array.isArray(req.files)) {
      newImagePaths = req.files.map((file) => '/uploads/products/' + file.filename);
    }

    const finalImages = [...retainedImages, ...newImagePaths];

    if (finalImages.length < 3) {
      req.session.error_msg = 'A product must have at least 3 images.';
      req.session.oldInput = req.body;
      return res.redirect(`/admin/products/edit/${req.params.id}`);
    }

    product.name = name.trim();
    product.category = category;
    product.description = description.trim();
    product.brand = brand ? brand.trim() : 'Livora';
    product.price = parseFloat(price);
    product.offerPrice = offerPrice ? parseFloat(offerPrice) : 0;
    product.stock = parseInt(stock, 10);
    product.images = finalImages;
    product.colors = toArray(req.body['colors[]']);
    product.sizes = toArray(req.body['sizes[]']);
    product.fabrics = toArray(req.body['fabrics[]']);
    product.isListed = status === 'active';

    await product.save();

    req.session.success_msg = `Product "${product.name}" updated successfully!`;
    res.redirect('/admin/products');
  } catch (err) {
    console.error('Error updating product:', err);
    req.session.error_msg = 'An error occurred while updating the product.';
    res.redirect(`/admin/products/edit/${req.params.id}`);
  }
};

// POST /admin/products/delete/:id (Soft Delete)
exports.softDeleteProduct = async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) {
      if (isAjaxRequest(req)) {
        return res.status(404).json({ success: false, message: 'Product not found.' });
      }
      req.session.error_msg = 'Product not found.';
      return res.redirect('/admin/products');
    }

    product.isDeleted = true;
    product.isListed = false;
    await product.save();

    if (isAjaxRequest(req)) {
      return res.json({ success: true, message: `Product "${product.name}" deleted successfully.` });
    }

    req.session.success_msg = `Product "${product.name}" deleted successfully.`;
    res.redirect('/admin/products');
  } catch (err) {
    console.error('Error soft deleting product:', err);
    if (isAjaxRequest(req)) {
      return res.status(500).json({ success: false, message: 'Server error while deleting product.' });
    }
    req.session.error_msg = 'Failed to delete product.';
    res.redirect('/admin/products');
  }
};

// POST /admin/products/restore/:id
exports.restoreProduct = async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) {
      if (isAjaxRequest(req)) {
        return res.status(404).json({ success: false, message: 'Product not found.' });
      }
      req.session.error_msg = 'Product not found.';
      return res.redirect('/admin/products');
    }

    product.isDeleted = false;
    product.isListed = true;
    await product.save();

    if (isAjaxRequest(req)) {
      return res.json({ success: true, message: `Product "${product.name}" restored successfully.` });
    }

    req.session.success_msg = `Product "${product.name}" restored successfully.`;
    res.redirect('/admin/products?showDeleted=true');
  } catch (err) {
    console.error('Error restoring product:', err);
    if (isAjaxRequest(req)) {
      return res.status(500).json({ success: false, message: 'Server error while restoring product.' });
    }
    req.session.error_msg = 'Failed to restore product.';
    res.redirect('/admin/products?showDeleted=true');
  }
};

