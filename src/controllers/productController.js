const Category = require('../models/Category');
const productService = require('../services/productService');
const { isAjaxRequest } = require('../utils/httpHelpers');
const { validationResult } = require('express-validator');
const cloudinaryService = require('../services/cloudinaryService');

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
async function parseColorImages(body, files) {
  const colorMap = {};

  // Handle newly uploaded files for each color
  if (Array.isArray(files)) {
    for (const file of files) {
      const match = file.fieldname.match(/^colorImages_(\d+)$/);
      if (match) {
        const idx = match[1];
        const colorName = (body[`colorImageColor_${idx}`] || '').trim();
        if (colorName) {
          if (!colorMap[colorName]) colorMap[colorName] = [];
          const uploadResult = await cloudinaryService.uploadFromBuffer(file.buffer, 'products');
          colorMap[colorName].push({ url: uploadResult.secure_url, publicId: uploadResult.public_id });
        }
      }
    }
  }

  // Handle existing images retained in edit (submitted as "publicId|url")
  Object.keys(body).forEach(key => {
    const match = key.match(/^existingColorImages_(\d+)$/);
    if (match) {
      const idx = match[1];
      const colorName = (body[`colorImageColor_${idx}`] || '').trim();
      if (colorName) {
        const raw = body[`existingColorImages_${idx}`];
        const entries = Array.isArray(raw) ? raw : (raw ? [raw] : []);
        if (!colorMap[colorName]) colorMap[colorName] = [];
        const existingObjs = entries.map(entry => {
          const [publicId, url] = entry.split('|');
          return { url: url || publicId, publicId: publicId && url ? publicId : null };
        });
        colorMap[colorName].push(...existingObjs);
      }
    }
  });

  const colorImages = [];
  Object.keys(colorMap).forEach(color => {
    const images = colorMap[color];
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
  console.log("--- POST /admin/products/add reached ---");
  try {

  console.log('--- POST /admin/products/add REQUEST BODY START ---');
  console.dir(req.body, { depth: null });
  console.log('--- REQUEST BODY END ---');

  // // ==== IMAGE DEBUG LOGS ====
  // console.log('========== IMAGE DEBUG ==========' );
  // console.log('req.files:', req.files);
  // console.log('req.files length:', Array.isArray(req.files) ? req.files.length : (req.files ? Object.keys(req.files).length : 0));
  // console.log('req.body keys:', Object.keys(req.body));
  // console.log('================================');

  const { name, category, description, price, offerPrice, status, stock } = req.body;

  const variantRows = parseVariantRows(req.body);
  console.log('Parsed variantRows:', variantRows);
    if (variantRows.length === 0) {
      req.session.error_msg = 'Add at least one variant combination.';
      req.session.oldInput  = req.body;
      return res.redirect('/admin/products/add');
    }

    let filesForParsing = req.files || [];
// If files are submitted under generic 'productImages' field, map them to the first color index expected by parseColorImages
if (filesForParsing.length && filesForParsing[0].fieldname === 'productImages') {
  filesForParsing = filesForParsing.map(f => ({ ...f, fieldname: 'colorImages_0' }));
}
const colorImages = await parseColorImages(req.body, filesForParsing);

    // Validate unique colors count of images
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
      brand:       'Livora',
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
    const colorImages = await parseColorImages(req.body, req.files || []);

    // Preserve old input on validation error
    if (!errors.isEmpty()) {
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

    const { name, category, description, price, offerPrice, status, stock } = req.body;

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
        // Determine which images were removed during edit and delete them from Cloudinary
        const publicIdsToDelete = [];
        if (Array.isArray(product.colorImages)) {
          product.colorImages.forEach(origGroup => {
            // Find matching group in submitted colorImages
            const newGroup = colorImages.find(g => (g.color || '').toLowerCase() === (origGroup.color || '').toLowerCase());
            if (!newGroup) return; // Skip if color not in submission
            const keepUrls = newGroup.images.map(img => img.url);
            (origGroup.images || []).forEach(img => {
              if (!keepUrls.includes(img.url) && img.publicId) {
                publicIdsToDelete.push(img.publicId);
              }
            });
          });
        }
        // Delete removed images from Cloudinary
        for (const pid of publicIdsToDelete) {
          try {
            await cloudinaryService.deleteByPublicId(pid);
          } catch (delErr) {
            console.error('Failed to delete Cloudinary image', pid, delErr);
          }
        }
    const mainImages = (colorImages.length > 0 && colorImages[0].images.length > 0)
      ? colorImages[0].images
      : product.images;

    const finalProductData = {
      name:         name.trim(),
      category,
      description:  description.trim(),
      brand:        'Livora',
      price:        parseFloat(price),
      offerPrice:   offerPrice ? parseFloat(offerPrice) : 0,
      stock:        parseInt(stock, 10) || 0,
      images:       mainImages,
      variantRows,
      colorImages,
      isListed:     status === 'active'
    };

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
        return res.status(404).json({ success: false, message: 'Invalid product ID or product not found.' });
      }
      req.session.error_msg = 'Invalid product ID or product not found.';
      return res.redirect(req.get('Referrer') || '/admin/products');
    }

    if (isAjaxRequest(req)) {
      return res.json({ success: true, message: `Product "${product.name}" deleted successfully.` });
    }

    req.session.success_msg = `Product "${product.name}" deleted successfully.`;
    res.redirect(req.get('Referrer') || '/admin/products');
  } catch (err) {
    console.error('Error soft deleting product:', err);
    if (isAjaxRequest(req)) {
      return res.status(500).json({ success: false, message: 'Server error while deleting product.' });
    }
    req.session.error_msg = 'Failed to delete product.';
    res.redirect(req.get('Referrer') || '/admin/products');
  }
};

// ── PATCH / POST /admin/products/restore/:id ─────────────────
exports.restoreProduct = async (req, res) => {
  try {
    const product = await productService.restoreProduct(req.params.id);
    if (!product) {
      if (isAjaxRequest(req)) {
        return res.status(404).json({ success: false, message: 'Invalid product ID or product not found.' });
      }
      req.session.error_msg = 'Invalid product ID or product not found.';
      return res.redirect(req.get('Referrer') || '/admin/products');
    }

    if (isAjaxRequest(req)) {
      return res.json({ success: true, message: `Product "${product.name}" restored successfully.` });
    }

    req.session.success_msg = `Product "${product.name}" restored successfully.`;
    res.redirect(req.get('Referrer') || '/admin/products');
  } catch (err) {
    console.error('Error restoring product:', err);
    if (isAjaxRequest(req)) {
      return res.status(500).json({ success: false, message: 'Server error while restoring product.' });
    }
    req.session.error_msg = 'Failed to restore product.';
    res.redirect(req.get('Referrer') || '/admin/products');
  }
};
