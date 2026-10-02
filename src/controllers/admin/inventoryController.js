import * as inventoryService from '../../services/admin/inventoryService.js';
import catchAsync from '../../utils/catchAsync.js';

export const getInventory = catchAsync(async (req, res, next) => {
  const page = parseInt(req.query.page, 10) || 1;
  const limit = 10;
  const search = (req.query.search || '').trim();
  const stockStatus = req.query.stockStatus || 'all';
  const category = req.query.category || 'all';
  const sort = req.query.sort || 'newest';

  const data = await inventoryService.getInventory({
    search,
    stockStatus,
    category,
    sort,
    page,
    limit,
  });

  const safeCurrentPage = Math.min(data.currentPage, Math.max(1, data.totalPages));
  const hasNext = safeCurrentPage < data.totalPages;
  const hasPrevious = safeCurrentPage > 1;

  const success_msg = req.session.success_msg || null;
  delete req.session.success_msg;
  const error_msg = req.session.error_msg || null;
  delete req.session.error_msg;

  const oldInput = req.session.oldInput || {};
  delete req.session.oldInput;
  const errors = req.session.validationErrors || [];
  delete req.session.validationErrors;

  res.render('admin/inventory/index', {
    title: 'Inventory & Stock Management - Livora Admin',
    inventory: data.inventory,
    totalItems: data.totalItems,
    totalPages: data.totalPages,
    currentPage: safeCurrentPage,
    hasNext,
    hasPrevious,
    search,
    stockStatus,
    category,
    sort: data.sort,
    limit: data.limit || limit,
    categories: data.categories,
    oldInput,
    errors,
    success_msg,
    error_msg,
    layout: 'layouts/admin-layout',
    path: '/admin/inventory',
  });
});

export const updateStock = catchAsync(async (req, res, next) => {
  const { productId, color, size, fabric, newStock } = req.body;
  const isAjax =
    req.xhr ||
    req.headers['x-requested-with'] === 'XMLHttpRequest' ||
    (req.headers.accept && req.headers.accept.includes('application/json'));

  try {
    await inventoryService.updateVariantStock({
      productId,
      color,
      size,
      fabric,
      newStock,
    });

    if (isAjax) {
      return res.json({
        success: true,
        message: 'Product stock updated successfully.',
      });
    }

    req.session.success_msg = 'Product stock updated successfully.';
    res.redirect('/admin/inventory');
  } catch (err) {
    if (isAjax) {
      return res.status(err.statusCode || 400).json({
        success: false,
        message: err.message || 'Failed to update stock.',
      });
    }
    req.session.error_msg = err.message || 'Failed to update stock.';
    res.redirect('/admin/inventory');
  }
});
