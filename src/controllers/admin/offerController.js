import * as offerService from '../../services/user/offerService.js';
import Product from '../../models/Product.js';
import Category from '../../models/Category.js';
import Offer from '../../models/Offer.js';
import catchAsync from '../../utils/catchAsync.js';

/**
 * GET /admin/offers
 * Offers listing page (shows ALL offers including deleted, no "Show Deleted" filter)
 */
export const getOffersPage = catchAsync(async (req, res) => {
  const page = parseInt(req.query.page, 10) || 1;
  const limit = parseInt(req.query.limit, 10) || 5;
  const search = (req.query.search || '').trim();
  const sort = req.query.sort || 'newest';

  const data = await offerService.getOffers({ search, sort, page, limit });

  const success_msg = req.session.success_msg || res.locals?.success_msg || null;
  delete req.session.success_msg;
  const error_msg = req.session.error_msg || res.locals?.error_msg || null;
  delete req.session.error_msg;

  res.render('admin/offers/index', {
    title: 'Offer Management - Livora Admin',
    offers: data.offers,
    currentPage: data.currentPage,
    totalPages: data.totalPages,
    totalOffers: data.totalOffers,
    search,
    sort,
    limit: data.limit,
    startIndex: data.skip,
    success_msg,
    error_msg,
    layout: 'layouts/admin-layout',
    path: '/admin/offers',
  });
});

/**
 * GET /admin/offers/add
 * Render Add Offer form page
 */
export const getAddOfferPage = catchAsync(async (req, res) => {
  const products = await Product.find({ isDeleted: false }).sort({ name: 1 });
  const categories = await Category.find({ isDeleted: false }).sort({ name: 1 });

  const oldInput = req.session.oldInput || {};
  delete req.session.oldInput;
  const validationErrors = req.session.validationErrors || [];
  delete req.session.validationErrors;

  res.render('admin/offers/add', {
    title: 'Add New Offer - Livora Admin',
    products,
    categories,
    oldInput,
    validationErrors,
    layout: 'layouts/admin-layout',
    path: '/admin/offers',
  });
});

/**
 * POST /admin/offers/add
 * Process Add Offer creation with strict field-level server-side validation
 */
export const postAddOffer = catchAsync(async (req, res) => {
  const {
    title,
    offerType,
    productId,
    categoryId,
    discountPercentage,
    startDate,
    expiryDate,
    status,
  } = req.body;
  const validationErrors = [];

  // 1. Offer Title
  if (!title || !title.trim()) {
    validationErrors.push({ path: 'title', msg: 'Offer title is required.' });
  } else {
    const trimmedTitle = title.trim();
    if (trimmedTitle.length < 3 || trimmedTitle.length > 100) {
      validationErrors.push({
        path: 'title',
        msg: 'Offer title must be between 3 and 100 characters.',
      });
    } else if (!/[a-zA-Z]/.test(trimmedTitle)) {
      validationErrors.push({
        path: 'title',
        msg: 'Offer title must contain letters and cannot consist of only numbers or special characters.',
      });
    } else if (/(.)\1{3,}/i.test(trimmedTitle)) {
      validationErrors.push({
        path: 'title',
        msg: 'Please enter a meaningful title, not repeated characters.',
      });
    } else {
      const letters = trimmedTitle.match(/[a-zA-Z]/g) || [];
      const uniqueLetters = new Set(letters.map((c) => c.toLowerCase()));
      if (letters.length >= 4 && uniqueLetters.size < 2) {
        validationErrors.push({ path: 'title', msg: 'Please enter a meaningful offer title.' });
      }
    }
  }

  // Description validation (if present)
  if (req.body.description && req.body.description.trim()) {
    const trimmedDesc = req.body.description.trim();
    if (!/[a-zA-Z]/.test(trimmedDesc)) {
      validationErrors.push({
        path: 'description',
        msg: 'Description must contain meaningful letters and cannot consist of only numbers or special characters.',
      });
    } else if (/(.)\1{3,}/i.test(trimmedDesc)) {
      validationErrors.push({
        path: 'description',
        msg: 'Description cannot consist of repeated characters.',
      });
    }
  }

  // 2. Offer Type
  if (!offerType || !['Product', 'Category'].includes(offerType)) {
    validationErrors.push({ path: 'offerType', msg: 'Offer type is required.' });
  } else {
    // 3. Target Product / Category
    if (offerType === 'Product' && (!productId || !productId.trim())) {
      validationErrors.push({
        path: 'productId',
        msg: 'Product selection is required for product offer.',
      });
    }
    if (offerType === 'Category' && (!categoryId || !categoryId.trim())) {
      validationErrors.push({
        path: 'categoryId',
        msg: 'Category selection is required for category offer.',
      });
    }
  }

  // 4. Discount Percentage
  if (
    discountPercentage === undefined ||
    discountPercentage === null ||
    discountPercentage.toString().trim() === ''
  ) {
    validationErrors.push({ path: 'discountPercentage', msg: 'Discount percentage is required.' });
  } else {
    const percent = parseFloat(discountPercentage);
    if (isNaN(percent)) {
      validationErrors.push({
        path: 'discountPercentage',
        msg: 'Discount percentage must be a valid number.',
      });
    } else if (percent <= 0) {
      validationErrors.push({
        path: 'discountPercentage',
        msg: 'Discount percentage must be greater than 0%.',
      });
    } else if (percent > 99) {
      validationErrors.push({
        path: 'discountPercentage',
        msg: 'Discount percentage cannot exceed 99%.',
      });
    }
  }

  // 5. Start Date (Required)
  let parsedStart = null;
  if (!startDate || !startDate.trim()) {
    validationErrors.push({ path: 'startDate', msg: 'Start date is required.' });
  } else {
    parsedStart = new Date(startDate);
    if (isNaN(parsedStart.getTime())) {
      validationErrors.push({ path: 'startDate', msg: 'Start date must be a valid date.' });
    } else {
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const startDay = new Date(
        parsedStart.getFullYear(),
        parsedStart.getMonth(),
        parsedStart.getDate()
      );
      if (startDay < today) {
        validationErrors.push({
          path: 'startDate',
          msg: 'Offer Start Date cannot be a previous date.',
        });
      }
    }
  }

  // 6. Expiry Date (Required)
  let parsedExpiry = null;
  if (!expiryDate || !expiryDate.trim()) {
    validationErrors.push({ path: 'expiryDate', msg: 'Expiry date is required.' });
  } else {
    parsedExpiry = new Date(expiryDate);
    if (isNaN(parsedExpiry.getTime())) {
      validationErrors.push({ path: 'expiryDate', msg: 'Expiry date must be a valid date.' });
    }
  }

  // Date Logic Check
  if (
    parsedStart &&
    parsedExpiry &&
    !isNaN(parsedStart.getTime()) &&
    !isNaN(parsedExpiry.getTime())
  ) {
    const startDay = new Date(
      parsedStart.getFullYear(),
      parsedStart.getMonth(),
      parsedStart.getDate()
    );
    const expiryDay = new Date(
      parsedExpiry.getFullYear(),
      parsedExpiry.getMonth(),
      parsedExpiry.getDate()
    );
    if (expiryDay < startDay) {
      validationErrors.push({
        path: 'expiryDate',
        msg: 'Expiry date cannot be before start date.',
      });
    }
  }

  // 7. Single Active Product / Category Offer Check
  if (offerType === 'Product' && productId && productId.trim()) {
    const now = new Date();
    const existingActive = await Offer.findOne({
      offerType: 'Product',
      product: productId.trim(),
      isDeleted: false,
      isListed: true,
      $and: [
        { $or: [{ startDate: null }, { startDate: { $lte: now } }] },
        { $or: [{ expiryDate: null }, { expiryDate: { $gte: now } }] },
      ],
    });

    if (existingActive) {
      validationErrors.push({ path: 'productId', msg: 'Product already has an existing offer.' });
    }
  }

  if (offerType === 'Category' && categoryId && categoryId.trim()) {
    const now = new Date();
    const existingActive = await Offer.findOne({
      offerType: 'Category',
      category: categoryId.trim(),
      isDeleted: false,
      isListed: true,
      $and: [
        { $or: [{ startDate: null }, { startDate: { $lte: now } }] },
        { $or: [{ expiryDate: null }, { expiryDate: { $gte: now } }] },
      ],
    });

    if (existingActive) {
      validationErrors.push({ path: 'categoryId', msg: 'Category already has an existing offer.' });
    }
  }

  if (validationErrors.length > 0) {
    const products = await Product.find({ isDeleted: false }).sort({ name: 1 });
    const categories = await Category.find({ isDeleted: false }).sort({ name: 1 });
    return res.render('admin/offers/add', {
      title: 'Add New Offer - Livora Admin',
      products,
      categories,
      oldInput: req.body,
      validationErrors,
      layout: 'layouts/admin-layout',
      path: '/admin/offers',
    });
  }

  try {
    await offerService.createOffer(req.body);
    req.session.success_msg = 'Offer created successfully!';
    return req.session.save(() => res.redirect('/admin/offers'));
  } catch (err) {
    console.error('Error creating offer:', err);
    let errPath = 'title';
    let errMsg = err.message || 'Failed to create offer.';
    if (errMsg.toLowerCase().includes('product')) {
      errPath = 'productId';
      errMsg = 'Product already has an existing offer.';
    } else if (errMsg.toLowerCase().includes('category')) {
      errPath = 'categoryId';
      errMsg = 'Category already has an existing offer.';
    }
    const products = await Product.find({ isDeleted: false }).sort({ name: 1 });
    const categories = await Category.find({ isDeleted: false }).sort({ name: 1 });
    return res.render('admin/offers/add', {
      title: 'Add New Offer - Livora Admin',
      products,
      categories,
      oldInput: req.body,
      validationErrors: [{ path: errPath, msg: errMsg }],
      layout: 'layouts/admin-layout',
      path: '/admin/offers',
    });
  }
});

/**
 * GET /admin/offers/edit/:id
 * Render Edit Offer form page
 */
export const getEditOfferPage = catchAsync(async (req, res) => {
  const offer = await offerService.getOfferById(req.params.id);
  if (!offer) {
    req.session.error_msg = 'Offer not found.';
    return res.redirect('/admin/offers');
  }

  const products = await Product.find({ isDeleted: false }).sort({ name: 1 });
  const categories = await Category.find({ isDeleted: false }).sort({ name: 1 });

  const oldInput = req.session.oldInput || null;
  delete req.session.oldInput;
  const validationErrors = req.session.validationErrors || [];
  delete req.session.validationErrors;

  res.render('admin/offers/edit', {
    title: 'Edit Offer - Livora Admin',
    offer,
    products,
    categories,
    oldInput,
    validationErrors,
    layout: 'layouts/admin-layout',
    path: '/admin/offers',
  });
});

/**
 * POST /admin/offers/edit/:id
 * Process Edit Offer update with strict field-level server-side validation
 */
export const postEditOffer = catchAsync(async (req, res) => {
  const {
    title,
    offerType,
    productId,
    categoryId,
    discountPercentage,
    startDate,
    expiryDate,
    status,
  } = req.body;
  const validationErrors = [];

  // 1. Offer Title
  if (!title || !title.trim()) {
    validationErrors.push({ path: 'title', msg: 'Offer title is required.' });
  } else {
    const trimmedTitle = title.trim();
    if (trimmedTitle.length < 3 || trimmedTitle.length > 100) {
      validationErrors.push({
        path: 'title',
        msg: 'Offer title must be between 3 and 100 characters.',
      });
    } else if (!/[a-zA-Z]/.test(trimmedTitle)) {
      validationErrors.push({
        path: 'title',
        msg: 'Offer title must contain letters and cannot consist of only numbers or special characters.',
      });
    } else if (/(.)\1{3,}/i.test(trimmedTitle)) {
      validationErrors.push({
        path: 'title',
        msg: 'Please enter a meaningful title, not repeated characters.',
      });
    } else {
      const letters = trimmedTitle.match(/[a-zA-Z]/g) || [];
      const uniqueLetters = new Set(letters.map((c) => c.toLowerCase()));
      if (letters.length >= 4 && uniqueLetters.size < 2) {
        validationErrors.push({ path: 'title', msg: 'Please enter a meaningful offer title.' });
      }
    }
  }

  // Description validation (if present)
  if (req.body.description && req.body.description.trim()) {
    const trimmedDesc = req.body.description.trim();
    if (!/[a-zA-Z]/.test(trimmedDesc)) {
      validationErrors.push({
        path: 'description',
        msg: 'Description must contain meaningful letters and cannot consist of only numbers or special characters.',
      });
    } else if (/(.)\1{3,}/i.test(trimmedDesc)) {
      validationErrors.push({
        path: 'description',
        msg: 'Description cannot consist of repeated characters.',
      });
    }
  }

  // 2. Offer Type
  if (!offerType || !['Product', 'Category'].includes(offerType)) {
    validationErrors.push({ path: 'offerType', msg: 'Offer type is required.' });
  } else {
    // 3. Target Product / Category
    if (offerType === 'Product' && (!productId || !productId.trim())) {
      validationErrors.push({
        path: 'productId',
        msg: 'Product selection is required for product offer.',
      });
    }
    if (offerType === 'Category' && (!categoryId || !categoryId.trim())) {
      validationErrors.push({
        path: 'categoryId',
        msg: 'Category selection is required for category offer.',
      });
    }
  }

  // 4. Discount Percentage
  if (
    discountPercentage === undefined ||
    discountPercentage === null ||
    discountPercentage.toString().trim() === ''
  ) {
    validationErrors.push({ path: 'discountPercentage', msg: 'Discount percentage is required.' });
  } else {
    const percent = parseFloat(discountPercentage);
    if (isNaN(percent)) {
      validationErrors.push({
        path: 'discountPercentage',
        msg: 'Discount percentage must be a valid number.',
      });
    } else if (percent <= 0) {
      validationErrors.push({
        path: 'discountPercentage',
        msg: 'Discount percentage must be greater than 0%.',
      });
    } else if (percent > 99) {
      validationErrors.push({
        path: 'discountPercentage',
        msg: 'Discount percentage cannot exceed 99%.',
      });
    }
  }

  // 5. Start Date (Required & cannot be in the past)
  let parsedStart = null;
  if (!startDate || !startDate.trim()) {
    validationErrors.push({ path: 'startDate', msg: 'Start date is required.' });
  } else {
    parsedStart = new Date(startDate);
    if (isNaN(parsedStart.getTime())) {
      validationErrors.push({ path: 'startDate', msg: 'Start date must be a valid date.' });
    } else {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const startDay = new Date(parsedStart);
      startDay.setHours(0, 0, 0, 0);
      if (startDay < today) {
        validationErrors.push({ path: 'startDate', msg: 'Start date cannot be in the past.' });
      }
    }
  }

  // 6. Expiry Date (Required)
  let parsedExpiry = null;
  if (!expiryDate || !expiryDate.trim()) {
    validationErrors.push({ path: 'expiryDate', msg: 'Expiry date is required.' });
  } else {
    parsedExpiry = new Date(expiryDate);
    if (isNaN(parsedExpiry.getTime())) {
      validationErrors.push({ path: 'expiryDate', msg: 'Expiry date must be a valid date.' });
    }
  }

  // Date Logic Check
  if (
    parsedStart &&
    parsedExpiry &&
    !isNaN(parsedStart.getTime()) &&
    !isNaN(parsedExpiry.getTime())
  ) {
    const startDay = new Date(
      parsedStart.getFullYear(),
      parsedStart.getMonth(),
      parsedStart.getDate()
    );
    const expiryDay = new Date(
      parsedExpiry.getFullYear(),
      parsedExpiry.getMonth(),
      parsedExpiry.getDate()
    );
    if (expiryDay < startDay) {
      validationErrors.push({
        path: 'expiryDate',
        msg: 'Expiry date cannot be before start date.',
      });
    }
  }

  // 7. Single Active Product / Category Offer Check (excluding current offer)
  if (offerType === 'Product' && productId && productId.trim()) {
    const now = new Date();
    const existingActive = await Offer.findOne({
      _id: { $ne: req.params.id },
      offerType: 'Product',
      product: productId.trim(),
      isDeleted: false,
      isListed: true,
      $and: [
        { $or: [{ startDate: null }, { startDate: { $lte: now } }] },
        { $or: [{ expiryDate: null }, { expiryDate: { $gte: now } }] },
      ],
    });

    if (existingActive) {
      validationErrors.push({ path: 'productId', msg: 'Product already has an existing offer.' });
    }
  }

  if (offerType === 'Category' && categoryId && categoryId.trim()) {
    const now = new Date();
    const existingActive = await Offer.findOne({
      _id: { $ne: req.params.id },
      offerType: 'Category',
      category: categoryId.trim(),
      isDeleted: false,
      isListed: true,
      $and: [
        { $or: [{ startDate: null }, { startDate: { $lte: now } }] },
        { $or: [{ expiryDate: null }, { expiryDate: { $gte: now } }] },
      ],
    });

    if (existingActive) {
      validationErrors.push({ path: 'categoryId', msg: 'Category already has an existing offer.' });
    }
  }

  if (validationErrors.length > 0) {
    const offer = await offerService.getOfferById(req.params.id);
    const products = await Product.find({ isDeleted: false }).sort({ name: 1 });
    const categories = await Category.find({ isDeleted: false }).sort({ name: 1 });
    return res.render('admin/offers/edit', {
      title: 'Edit Offer - Livora Admin',
      offer: offer || { _id: req.params.id },
      products,
      categories,
      oldInput: req.body,
      validationErrors,
      layout: 'layouts/admin-layout',
      path: '/admin/offers',
    });
  }

  try {
    await offerService.updateOffer(req.params.id, req.body);
    req.session.success_msg = 'Offer updated successfully!';
    return req.session.save(() => res.redirect('/admin/offers'));
  } catch (err) {
    console.error('Error updating offer:', err);
    let errPath = 'title';
    let errMsg = err.message || 'Failed to update offer.';
    if (errMsg.toLowerCase().includes('product')) {
      errPath = 'productId';
      errMsg = 'Product already has an existing offer.';
    } else if (errMsg.toLowerCase().includes('category')) {
      errPath = 'categoryId';
      errMsg = 'Category already has an existing offer.';
    }
    const offer = await offerService.getOfferById(req.params.id);
    const products = await Product.find({ isDeleted: false }).sort({ name: 1 });
    const categories = await Category.find({ isDeleted: false }).sort({ name: 1 });
    return res.render('admin/offers/edit', {
      title: 'Edit Offer - Livora Admin',
      offer: offer || { _id: req.params.id },
      products,
      categories,
      oldInput: req.body,
      validationErrors: [{ path: errPath, msg: errMsg }],
      layout: 'layouts/admin-layout',
      path: '/admin/offers',
    });
  }
});

/**
 * POST /admin/offers/delete/:id
 * Soft delete offer (sets isDeleted = true, isListed = false)
 */
export const softDeleteOffer = catchAsync(async (req, res) => {
  try {
    await offerService.softDeleteOffer(req.params.id);
    req.session.success_msg = 'Offer deleted successfully.';
  } catch (err) {
    req.session.error_msg = err.message || 'Failed to delete offer.';
  }
  res.redirect('/admin/offers');
});

/**
 * POST /admin/offers/restore/:id
 * Restore soft-deleted offer (sets isDeleted = false, isListed = true)
 */
export const restoreOffer = catchAsync(async (req, res) => {
  try {
    await offerService.restoreOffer(req.params.id);
    req.session.success_msg = 'Offer restored successfully!';
  } catch (err) {
    req.session.error_msg = err.message || 'Failed to restore offer.';
  }
  res.redirect('/admin/offers');
});

// Legacy handler fallbacks for quick forms
export const postProductOffer = catchAsync(async (req, res) => {
  const { productId, offerPercentage } = req.body;
  await offerService.updateProductOffer(productId, offerPercentage);
  req.session.success_msg = 'Product offer updated successfully.';
  res.redirect('/admin/offers');
});

export const postCategoryOffer = catchAsync(async (req, res) => {
  const { categoryId, offerPercentage } = req.body;
  await offerService.updateCategoryOffer(categoryId, offerPercentage);
  req.session.success_msg = 'Category offer updated successfully.';
  res.redirect('/admin/offers');
});

export const deleteProductOffer = softDeleteOffer;
export const deleteCategoryOffer = softDeleteOffer;
