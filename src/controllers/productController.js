const Category = require('../models/Category');
const productService = require('../services/productService');
const { isAjaxRequest } = require('../utils/httpHelpers');
const { validationResult } = require('express-validator');

function toArray(val) {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

/**
 * Parse flat variantRows from form body.
 */
function parseVariantRows(body) {
  const colors  = toArray(body['variantRowColor[]']  || body.variantRowColor);
  const fabrics = toArray(body['variantRowFabric[]'] || body.variantRowFabric);
  const sizes   = toArray(body['variantRowSize[]']   || body.variantRowSize);
  const stocks  = toArray(body['variantRowStock[]']  || body.variantRowStock);

  const variantRows = [];
  const len = Math.min(colors.length, fabrics.length, sizes.length);

  for (let i = 0; i < len; i++) {
    const color  = (colors[i]  || '').trim();
    const fabric = (fabrics[i] || '').trim();
    const size   = (sizes[i]   || '').trim();
    const stock  = Math.max(0, parseInt(stocks[i] || '0', 10) || 0);

    if (!color || !fabric || !size) continue;

    const status = stock > 0 ? 'Active' : 'Out of Stock';
    variantRows.push({ color, fabric, size, stock, status });
  }

  return variantRows;
}

/**
 * Parse colorImages from form body + uploaded files.
 */
function parseColorImages(body, files) {
  const colorMap = {};

  if (Array.isArray(files)) {
    files.forEach(f => {
      const match = f.fieldname.match(/^colorImages_(\d+)$/);
      if (match) {
        const cIdx = match[1];
        const colorName = (body[`colorImageColor_${cIdx}`] || '').trim();
        if (colorName) {
          if (!colorMap[colorName]) colorMap[colorName] = [];
          colorMap[colorName].push('/uploads/products/' + f.filename);
        }
      }
    });
  }

  Object.keys(body).forEach(key => {
    const matchColorKey = key.match(/^colorImageColor_(\d+)$/);
    if (matchColorKey) {
      const cIdx = matchColorKey[1];
      const colorName = (body[key] || '').trim();
      if (colorName) {
        const existing = toArray(body[`existingColorImages_${cIdx}[]`] || body[`existingColorImages_${cIdx}`]);
        if (!colorMap[colorName]) colorMap[colorName] = [];
        colorMap[colorName].push(...existing);
      }
    }
  });

  const colorImages = [];
  Object.keys(colorMap).forEach(color => {
    const images = Array.from(new Set(colorMap[color]));
    colorImages.push({ color, images });
  });

  return colorImages;
}

// ── GET /admin/products ──────────────────────────────────────
exports.getProducts = async (req, res) => {
  try {
    const page  = parseInt(req.query.page, 10) || 1;
    const limit = 5;
    const search      = (req.query.search || '').trim();
    const sort        = req.query.sort || 'newest';
    const showDeleted = req.query.showDeleted === 'true';

    const data = await productService.getProducts({ search, sort, showDeleted, page, limit });

    res.render('admin/products/index', {
      title: 'Product Management - Livora Admin',
      products: data.products,
      currentPage: data.currentPage,
      totalPages: data.totalPages,
      totalProducts: data.totalProducts,
      search,
      sort,
      showDeleted,
      limit: data.limit,
      startIndex: data.skip,
      layout: 'layouts/admin-layout'
    });
  } catch (err) {
    console.error('Error fetching products:', err);
    req.session.error_msg = 'Failed to load products. Please try again.';
    res.redirect('/admin/dashboard');
  }
};

// ── GET /admin/products/add ──────────────────────────────────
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

// ── POST /admin/products/add ─────────────────────────────────
exports.postAddProduct = async (req, res) => {
  try {
    const { name, category, description, brand, price, offerPrice, status, stock } = req.body;

    const variantRows = parseVariantRows(req.body);
    if (variantRows.length === 0) {
      req.session.error_msg = 'Add at least one variant combination.';
      req.session.oldInput  = req.body;
      return res.redirect('/admin/products/add');
    }

    const colorImages = parseColorImages(req.body, req.files || []);

    // Extract unique colors from variant rows
    const colorsSet = new Set();
    variantRows.forEach(r => { if (r.color) colorsSet.add(r.color.trim()); });
    const uniqueColors = Array.from(colorsSet);

    for (const color of uniqueColors) {
      const cImgObj = colorImages.find(c => (c.color || '').toLowerCase() === color.toLowerCase());
      const count = cImgObj ? (cImgObj.images || []).length : 0;
      if (count < 2 || count > 5) {
        req.session.error_msg = `Color "${color}" requires between 2 and 5 images. Currently: ${count}`;
        req.session.oldInput  = req.body;
        return res.redirect('/admin/products/add');
      }
    }

    const mainImages = (colorImages.length > 0 && colorImages[0].images.length > 0)
      ? colorImages[0].images
      : [];

    const newProduct = await productService.createProduct({
      name:        name.trim(),
      category,
      description: description.trim(),
      brand:       brand ? brand.trim() : 'Livora',
      price:       parseFloat(price),
      offerPrice:  offerPrice ? parseFloat(offerPrice) : 0,
      stock:       parseInt(stock, 10) || 0,
      images:      mainImages,
      variantRows,
      colorImages,
      isListed:    status === 'active',
      isDeleted:   false
    });

    req.session.success_msg = `Product "${newProduct.name}" added successfully!`;
    res.redirect('/admin/products');
  } catch (err) {
    console.error('Error adding product:', err);
    req.session.error_msg = 'An error occurred while creating the product.';
    req.session.oldInput  = req.body;
    res.redirect('/admin/products/add');
  }
};

// ── GET /admin/products/edit/:id ─────────────────────────────
exports.getEditProduct = async (req, res) => {
  try {
    // Fetch product with all necessary data (including variants and color images)
    const product = await productService.getProductById(req.params.id);
    console.log('EDIT PRODUCT FROM DB:', JSON.stringify(product, null, 2));
    if (!product) {
      req.session.error_msg = 'Product not found.';
      return res.redirect('/admin/products');
    }

    const categories = await Category.find({ isDeleted: false, isListed: true }).sort({ name: 1 });

    // Extract variantRows and colorImages for the edit view
    const variantRows = product.variantRows || [];
    const colorImages = product.colorImages || [];

    // Render edit page without side‑effects
    res.render('admin/products/edit', {
      title: 'Edit Product - Livora Admin',
      product,
      categories,
      variantRows,
      colorImages,
      layout: 'layouts/admin-layout'
    });
  } catch (err) {
    console.error('Error loading edit product page:', err);
    req.session.error_msg = 'Product not found.';
    res.redirect('/admin/products');
  }
};

// ── POST /admin/products/edit/:id ────────────────────────────
exports.postEditProduct = async (req, res) => {
  try {
    const product = await productService.getProductById(req.params.id);
    if (!product) {
      req.session.error_msg = 'Product not found.';
      return res.redirect('/admin/products');
    }

    const categories = await Category.find({ isDeleted: false, isListed: true }).sort({ name: 1 });

    const errors = validationResult(req);
    const variantRows = parseVariantRows(req.body);
    const colorImages = parseColorImages(req.body, req.files || []);

    // DEBUG: Log request body and files
    console.log('EDIT PRODUCT BODY:', JSON.stringify(req.body, null, 2));
    console.log('EDIT PRODUCT FILES:', req.files);

    if (!errors.isEmpty()) {
      // Preserve form state on validation failure
      const oldInput = { ...req.body };
      return res.status(400).render('admin/products/edit', {
        title: 'Edit Product - Livora Admin',
        product,
        categories,
        validationErrors: errors.array(),
        oldInput,
        variantRows,
        colorImages,
        error_msg: 'Please check the highlighted errors and try again.',
        layout: 'layouts/admin-layout'
      });
    }

    // Duplicate variant detection
    if (productService.hasDuplicateVariantRows(variantRows)) {
      const oldInput = { ...req.body };
      return res.status(400).render('admin/products/edit', {
        title: 'Edit Product - Livora Admin',
        product,
        categories,
        validationErrors: [{ path: 'variants', msg: 'This variant combination already exists.' }],
        oldInput,
        variantRows,
        colorImages,
        error_msg: 'This variant combination already exists.',
        layout: 'layouts/admin-layout'
      });
    }

    const { name, category, description, brand, price, offerPrice, status, stock } = req.body;

    // Validate color image counts per color
    const colorsSet = new Set();
    variantRows.forEach(r => { if (r.color) colorsSet.add(r.color.trim()); });
    const uniqueColors = Array.from(colorsSet);

    for (const color of uniqueColors) {
      const cImgObj = colorImages.find(c => (c.color || '').toLowerCase() === color.toLowerCase());
      const count = cImgObj ? (cImgObj.images || []).length : 0;
      if (count < 2 || count > 5) {
        return res.status(400).render('admin/products/edit', {
          title: 'Edit Product - Livora Admin',
          product,
          categories,
          validationErrors: [{ path: 'colorImages', msg: `Color "${color}" requires between 2 and 5 images. Currently: ${count}` }],
          oldInput: { ...req.body },
          variantRows,
          colorImages,
          error_msg: `Color "${color}" requires between 2 and 5 images. Currently: ${count}`,
          layout: 'layouts/admin-layout'
        });
      }
    }

    const mainImages = (colorImages.length > 0 && colorImages[0].images.length > 0)
      ? colorImages[0].images
      : product.images;

    // Prepare final data (do not inject defaults for missing arrays)
    const finalProductData = {
      name:         name.trim(),
      category,
      description:  description.trim(),
      brand:        brand ? brand.trim() : 'Livora',
      price:        parseFloat(price),
      offerPrice:   offerPrice ? parseFloat(offerPrice) : 0,
      stock:        parseInt(stock, 10) || 0,
      images:       mainImages,
      variantRows,
      colorImages,
      isListed:     status === 'active'
    };

    console.log('FINAL PRODUCT DATA:', JSON.stringify(finalProductData, null, 2));

    const updatedProduct = await productService.updateProduct(req.params.id, finalProductData);

    req.session.success_msg = `Product "${updatedProduct.name}" updated successfully!`;
    res.redirect('/admin/products');
  } catch (err) {
    console.error('Error updating product:', err);
    req.session.error_msg = 'An error occurred while updating the product.';
    res.redirect(`/admin/products/edit/${req.params.id}`);
  }
};

// ── PATCH / POST /admin/products/delete/:id (Soft Delete) ────
exports.softDeleteProduct = async (req, res) => {
  try {
    const product = await productService.softDeleteProduct(req.params.id);
    if (!product) {
      if (isAjaxRequest(req)) {
        return res.status(404).json({ success: false, message: 'Product not found.' });
      }
      req.session.error_msg = 'Product not found.';
      return res.redirect('/admin/products');
    }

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

// ── PATCH / POST /admin/products/restore/:id ─────────────────
exports.restoreProduct = async (req, res) => {
  try {
    const product = await productService.restoreProduct(req.params.id);
    if (!product) {
      if (isAjaxRequest(req)) {
        return res.status(404).json({ success: false, message: 'Product not found.' });
      }
      req.session.error_msg = 'Product not found.';
      return res.redirect('/admin/products');
    }

    if (isAjaxRequest(req)) {
      return res.json({ success: true, message: `Product "${product.name}" restored successfully.` });
    }

    req.session.success_msg = `Product "${product.name}" restored successfully.`;
    res.redirect('/admin/products');
  } catch (err) {
    console.error('Error restoring product:', err);
    if (isAjaxRequest(req)) {
      return res.status(500).json({ success: false, message: 'Server error while restoring product.' });
    }
    req.session.error_msg = 'Failed to restore product.';
    res.redirect('/admin/products');
  }
};
