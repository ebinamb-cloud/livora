import Category from '../../models/Category.js';
import * as productService from '../../services/user/productService.js';
import { validationResult } from 'express-validator';
import cloudinaryService from '../../services/user/cloudinaryService.js';

const isAjaxRequest = (req) =>
  Boolean(
    req.xhr ||
    req.headers['x-requested-with'] === 'XMLHttpRequest' ||
    (req.headers.accept && req.headers.accept.includes('application/json'))
  );

function toArray(val) {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

/**
 * Parse flat variantRows from form body.
 */
function parseVariantRows(body) {
  const colors = toArray(body['variantRowColor[]'] || body.variantRowColor);
  const fabrics = toArray(body['variantRowFabric[]'] || body.variantRowFabric);
  const sizes = toArray(body['variantRowSize[]'] || body.variantRowSize);
  const prices = toArray(body['variantRowPrice[]'] || body.variantRowPrice);
  const offerPrices = toArray(body['variantRowOfferPrice[]'] || body.variantRowOfferPrice);
  const stocks = toArray(body['variantRowStock[]'] || body.variantRowStock);

  const variantRows = [];
  const len = Math.min(colors.length, fabrics.length, sizes.length);

  for (let i = 0; i < len; i++) {
    const color = (colors[i] || '').trim();
    const fabric = (fabrics[i] || '').trim();
    const size = (sizes[i] || '').trim();
    const rawPrice = prices[i] !== undefined && prices[i] !== null ? String(prices[i]).trim() : '';
    const rawOffer =
      offerPrices[i] !== undefined && offerPrices[i] !== null ? String(offerPrices[i]).trim() : '';
    const rawStock = stocks[i] !== undefined && stocks[i] !== null ? String(stocks[i]).trim() : '0';

    if (!color || !fabric || !size) continue;

    const parsedPrice = parseFloat(rawPrice);
    const price =
      rawPrice !== '' && !isNaN(parsedPrice) && parsedPrice >= 0 ? parsedPrice : rawPrice;

    let offerPrice = undefined;
    if (rawOffer !== '') {
      const parsedOffer = parseFloat(rawOffer);
      offerPrice = !isNaN(parsedOffer) && parsedOffer > 0 ? parsedOffer : rawOffer;
    }

    const parsedStock = parseInt(rawStock, 10);
    const stock =
      rawStock !== '' && !isNaN(parsedStock) && parsedStock >= 0 ? parsedStock : rawStock;

    const status = (parseInt(stock, 10) || 0) > 0 ? 'Active' : 'Out of Stock';
    variantRows.push({ color, fabric, size, price, offerPrice, stock, status });
  }

  return variantRows;
}

/**
 * Parse colorImages from form body + uploaded files.
 */
async function parseColorImages(body, files) {
  const colorMap = {};

  if (Array.isArray(files)) {
    for (const file of files) {
      const match = file.fieldname.match(/^colorImages_(\d+)$/);
      if (match) {
        const idx = match[1];
        const colorName = (body[`colorImageColor_${idx}`] || '').trim();
        if (colorName) {
          if (!colorMap[colorName]) colorMap[colorName] = [];
          const uploadResult = await cloudinaryService.uploadFromBuffer(file.buffer, 'products');
          colorMap[colorName].push({
            url: uploadResult.secure_url,
            publicId: uploadResult.public_id,
          });
        }
      }
    }
  }

  Object.keys(body).forEach((key) => {
    const match = key.match(/^existingColorImages_(\d+)$/);
    if (match) {
      const idx = match[1];
      const colorName = (body[`colorImageColor_${idx}`] || '').trim();
      if (colorName) {
        const raw = body[`existingColorImages_${idx}`];
        const entries = Array.isArray(raw) ? raw : raw ? [raw] : [];
        if (!colorMap[colorName]) colorMap[colorName] = [];
        const existingObjs = entries.map((entry) => {
          const [publicId, url] = entry.split('|');
          return { url: url || publicId, publicId: publicId && url ? publicId : null };
        });
        colorMap[colorName].push(...existingObjs);
      }
    }
  });

  const colorImages = [];
  Object.keys(colorMap).forEach((color) => {
    const images = colorMap[color];
    colorImages.push({ color, images });
  });

  return colorImages;
}

export const getProducts = async (req, res) => {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = 5;
    const search = (req.query.search || '').trim();
    const sort = req.query.sort || 'newest';
    const showDeleted = req.query.showDeleted === 'true';

    const data = await productService.getProducts({ search, sort, showDeleted, page, limit });

    const success_msg = req.session?.success_msg || res.locals?.success_msg || null;
    if (req.session?.success_msg) delete req.session.success_msg;
    const error_msg = req.session?.error_msg || res.locals?.error_msg || null;
    if (req.session?.error_msg) delete req.session.error_msg;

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
      success_msg,
      error_msg,
      layout: 'layouts/admin-layout',
    });
  } catch (err) {
    console.error('Error fetching products:', err);
    req.session.error_msg = 'Failed to load products. Please try again.';
    res.redirect('/admin/dashboard');
  }
};

export const getAddProduct = async (req, res) => {
  try {
    const categories = await Category.find({ isDeleted: false, isListed: true }).sort({ name: 1 });
    const oldInput = req.session.oldInput || {};
    const validationErrors = req.session.validationErrors || [];
    delete req.session.oldInput;
    delete req.session.validationErrors;
    res.render('admin/products/add', {
      title: 'Add New Product - Livora Admin',
      categories,
      oldInput,
      validationErrors,
      layout: 'layouts/admin-layout',
    });
  } catch (err) {
    console.error('Error loading add product page:', err);
    req.session.error_msg = 'Failed to load category options.';
    res.redirect('/admin/products');
  }
};

/**
 * Helper to check image counts per unique color (2 to 5 images required per color).
 */
function checkColorImageCounts(variantRows, colorImages) {
  const colorsSet = new Set();
  variantRows.forEach((r) => {
    if (r.color) colorsSet.add(r.color.trim());
  });
  for (const color of colorsSet) {
    const cImgObj = colorImages.find((c) => (c.color || '').toLowerCase() === color.toLowerCase());
    const count = cImgObj ? (cImgObj.images || []).length : 0;
    if (count < 2 || count > 5) {
      return `Color "${color}" requires between 2 and 5 images. Currently: ${count}`;
    }
  }
  return null;
}

/**
 * Helper to render edit view with validation/business errors.
 */
function renderEditError(
  res,
  { product, categories, variantRows, colorImages, validationErrors, errorMsg, body }
) {
  return res.status(400).render('admin/products/edit', {
    title: 'Edit Product - Livora Admin',
    product,
    categories,
    validationErrors,
    oldInput: { ...body },
    variantRows,
    colorImages,
    error_msg: errorMsg,
    layout: 'layouts/admin-layout',
  });
}

// ── POST /admin/products/add ─────────────────────────────────
export const postAddProduct = async (req, res) => {
  try {
    const { name, category, description, status, stock } = req.body;

    const variantRows = parseVariantRows(req.body);
    if (variantRows.length === 0) {
      req.session.error_msg = 'Add at least one variant combination.';
      req.session.oldInput = req.body;
      return res.redirect('/admin/products/add');
    }

    let filesForParsing = req.files || [];
    if (filesForParsing.length && filesForParsing[0].fieldname === 'productImages') {
      filesForParsing = filesForParsing.map((f) => ({ ...f, fieldname: 'colorImages_0' }));
    }
    const colorImages = await parseColorImages(req.body, filesForParsing);

    const imageCountErr = checkColorImageCounts(variantRows, colorImages);
    if (imageCountErr) {
      req.session.error_msg = imageCountErr;
      req.session.oldInput = req.body;
      return res.redirect('/admin/products/add');
    }

    const mainImages =
      colorImages.length > 0 && colorImages[0].images.length > 0 ? colorImages[0].images : [];

    const defaultVariant = variantRows[0] || {};

    const newProduct = await productService.createProduct({
      name: name.trim(),
      category,
      description: description.trim(),
      brand: 'Livora',
      price: defaultVariant.price || 0,
      offerPrice:
        typeof defaultVariant.offerPrice === 'number' && defaultVariant.offerPrice > 0
          ? defaultVariant.offerPrice
          : undefined,
      stock: parseInt(stock, 10) || 0,
      images: mainImages,
      variantRows,
      colorImages,
      isListed: status === 'active',
      isDeleted: false,
    });

    req.session.success_msg = `Product "${newProduct.name}" added successfully!`;
    res.redirect('/admin/products');
  } catch (err) {
    console.error('Error adding product:', err);
    req.session.error_msg = 'An error occurred while creating the product.';
    req.session.oldInput = req.body;
    res.redirect('/admin/products/add');
  }
};

// ── GET /admin/products/edit/:id ─────────────────────────────
export const getEditProduct = async (req, res) => {
  try {
    const product = await productService.getProductById(req.params.id);
    if (!product) {
      req.session.error_msg = 'Product not found.';
      return res.redirect('/admin/products');
    }

    const categories = await Category.find({ isDeleted: false, isListed: true }).sort({ name: 1 });

    const variantRows = product.variantRows || [];
    const colorImages = product.colorImages || [];

    res.render('admin/products/edit', {
      title: 'Edit Product - Livora Admin',
      product,
      categories,
      variantRows,
      colorImages,
      layout: 'layouts/admin-layout',
    });
  } catch (err) {
    console.error('Error loading edit product page:', err);
    req.session.error_msg = 'Product not found.';
    res.redirect('/admin/products');
  }
};

export const postEditProduct = async (req, res) => {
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

    if (!errors.isEmpty()) {
      return renderEditError(res, {
        product,
        categories,
        variantRows,
        colorImages,
        body: req.body,
        validationErrors: errors.array(),
        errorMsg: 'Please check the highlighted errors and try again.',
      });
    }

    if (productService.hasDuplicateVariantRows(variantRows)) {
      return renderEditError(res, {
        product,
        categories,
        variantRows,
        colorImages,
        body: req.body,
        validationErrors: [{ path: 'variants', msg: 'This variant combination already exists.' }],
        errorMsg: 'This variant combination already exists.',
      });
    }

    const { name, category, description, status, stock } = req.body;

    const imageCountErr = checkColorImageCounts(variantRows, colorImages);
    if (imageCountErr) {
      return renderEditError(res, {
        product,
        categories,
        variantRows,
        colorImages,
        body: req.body,
        validationErrors: [{ path: 'colorImages', msg: imageCountErr }],
        errorMsg: imageCountErr,
      });
    }

    const publicIdsToDelete = [];
    if (Array.isArray(product.colorImages)) {
      product.colorImages.forEach((origGroup) => {
        const newGroup = colorImages.find(
          (g) => (g.color || '').toLowerCase() === (origGroup.color || '').toLowerCase()
        );
        if (!newGroup) return;
        const keepUrls = newGroup.images.map((img) => img.url);
        (origGroup.images || []).forEach((img) => {
          if (!keepUrls.includes(img.url) && img.publicId) {
            publicIdsToDelete.push(img.publicId);
          }
        });
      });
    }

    for (const pid of publicIdsToDelete) {
      try {
        await cloudinaryService.deleteByPublicId(pid);
      } catch (delErr) {
        console.error('Failed to delete Cloudinary image', pid, delErr);
      }
    }

    const mainImages =
      colorImages.length > 0 && colorImages[0].images.length > 0
        ? colorImages[0].images
        : product.images;

    const defaultVariant = variantRows[0] || {};

    const finalProductData = {
      name: name.trim(),
      category,
      description: description.trim(),
      brand: 'Livora',
      price: defaultVariant.price || 0,
      offerPrice:
        typeof defaultVariant.offerPrice === 'number' && defaultVariant.offerPrice > 0
          ? defaultVariant.offerPrice
          : undefined,
      stock: parseInt(stock, 10) || 0,
      images: mainImages,
      variantRows,
      colorImages,
      isListed: status === 'active',
    };

    const updatedProduct = await productService.updateProduct(req.params.id, finalProductData);

    req.session.success_msg = `Product "${updatedProduct.name}" updated successfully!`;

    if (isAjaxRequest(req)) {
      return res.json({
        success: true,
        message: `Product "${updatedProduct.name}" updated successfully!`,
        redirectUrl: '/admin/products',
      });
    }

    return res.redirect('/admin/products');
  } catch (err) {
    console.error('Error updating product:', err);
    req.session.error_msg = 'An error occurred while updating the product.';
    res.redirect(`/admin/products/edit/${req.params.id}`);
  }
};

export const softDeleteProduct = async (req, res) => {
  try {
    const product = await productService.softDeleteProduct(req.params.id);
    if (!product) {
      if (req.xhr) {
        return res
          .status(404)
          .json({ success: false, message: 'Invalid product ID or product not found.' });
      }
      req.session.error_msg = 'Invalid product ID or product not found.';
      return res.redirect(req.get('Referrer') || '/admin/products');
    }

    if (req.xhr) {
      return res.json({
        success: true,
        message: `Product "${product.name}" deleted successfully.`,
      });
    }

    req.session.success_msg = `Product "${product.name}" deleted successfully.`;
    res.redirect(req.get('Referrer') || '/admin/products');
  } catch (err) {
    console.error('Error soft deleting product:', err);
    if (req.xhr) {
      return res
        .status(500)
        .json({ success: false, message: 'Unable to delete product. Please try again.' });
    }
    req.session.error_msg = 'Unable to delete product. Please try again.';
    res.redirect(req.get('Referrer') || '/admin/products');
  }
};

export const restoreProduct = async (req, res) => {
  try {
    const product = await productService.restoreProduct(req.params.id);
    if (!product) {
      if (req.xhr) {
        return res
          .status(404)
          .json({ success: false, message: 'Invalid product ID or product not found.' });
      }
      req.session.error_msg = 'Invalid product ID or product not found.';
      return res.redirect(req.get('Referrer') || '/admin/products');
    }

    if (req.xhr) {
      return res.json({
        success: true,
        message: `Product "${product.name}" restored successfully.`,
      });
    }

    req.session.success_msg = `Product "${product.name}" restored successfully.`;
    res.redirect(req.get('Referrer') || '/admin/products');
  } catch (err) {
    console.error('Error restoring product:', err);
    if (req.xhr) {
      return res
        .status(500)
        .json({ success: false, message: 'Unable to restore product. Please try again.' });
    }
    req.session.error_msg = 'Unable to restore product. Please try again.';
    res.redirect(req.get('Referrer') || '/admin/products');
  }
};
