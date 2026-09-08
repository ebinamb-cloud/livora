const offerService = require('../services/offerService');
const Product = require('../models/Product');
const Category = require('../models/Category');
const catchAsync = require('../utils/catchAsync');

exports.getOffersPage = catchAsync(async (req, res) => {
  const products = await Product.find({ isDeleted: false }).populate('category').sort({ name: 1 });
  const categories = await Category.find({ isDeleted: false }).sort({ name: 1 });

  const success_msg = req.session.success_msg || null;
  delete req.session.success_msg;
  const error_msg = req.session.error_msg || null;
  delete req.session.error_msg;

  res.render('admin/offers/index', {
    title: 'Offer Management - Livora Admin',
    products,
    categories,
    success_msg,
    error_msg,
    layout: 'layouts/admin-layout',
    path: '/admin/offers'
  });
});

exports.postProductOffer = catchAsync(async (req, res) => {
  const { productId, offerPercentage } = req.body;
  await offerService.updateProductOffer(productId, offerPercentage);

  req.session.success_msg = 'Product offer updated successfully.';
  res.redirect('/admin/offers');
});

exports.postCategoryOffer = catchAsync(async (req, res) => {
  const { categoryId, offerPercentage } = req.body;
  await offerService.updateCategoryOffer(categoryId, offerPercentage);

  req.session.success_msg = 'Category offer updated successfully for all eligible products.';
  res.redirect('/admin/offers');
});

exports.deleteProductOffer = catchAsync(async (req, res) => {
  const { productId } = req.params;
  await offerService.removeProductOffer(productId);

  req.session.success_msg = 'Product offer removed.';
  res.redirect('/admin/offers');
});

exports.deleteCategoryOffer = catchAsync(async (req, res) => {
  const { categoryId } = req.params;
  await offerService.removeCategoryOffer(categoryId);

  req.session.success_msg = 'Category offer removed.';
  res.redirect('/admin/offers');
});
