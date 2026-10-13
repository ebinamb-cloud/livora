import Category from '../../models/Category.js';
import cloudinaryService from '../../services/user/cloudinaryService.js';
import { validationResult } from 'express-validator';
import * as offerService from '../../services/user/offerService.js';

const isAjaxRequest = (req) =>
  Boolean(
    req.xhr ||
    req.headers['x-requested-with'] === 'XMLHttpRequest' ||
    (req.headers.accept && req.headers.accept.includes('application/json'))
  );

const escapeRegex = (string) => string.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');

const SORT_MAP = {
  oldest: { createdAt: 1 },
  name_asc: { name: 1 },
  name_desc: { name: -1 },
  listed: { isListed: -1, createdAt: -1 },
  unlisted: { isListed: 1, createdAt: -1 },
  newest: { createdAt: -1 },
};

function getSortObject(sortKey) {
  return SORT_MAP[sortKey] || SORT_MAP.newest;
}
export const getCategories = async (req, res) => {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = 5;
    const skip = (page - 1) * limit;
    const search = (req.query.search || '').trim();
    const sort = req.query.sort || 'newest';

    const query = {};
    if (search) {
      const searchRegex = new RegExp(escapeRegex(search), 'i');
      query.$or = [{ name: searchRegex }, { description: searchRegex }];
    }

    const totalCategories = await Category.countDocuments(query);
    const totalPages = Math.ceil(totalCategories / limit) || 1;

    const categories = await Category.find(query)
      .sort(getSortObject(sort))
      .skip(skip)
      .limit(limit);

    const success_msg = req.session?.success_msg || res.locals?.success_msg || null;
    if (req.session?.success_msg) delete req.session.success_msg;
    const error_msg = req.session?.error_msg || res.locals?.error_msg || null;
    if (req.session?.error_msg) delete req.session.error_msg;

    res.render('admin/categories/index', {
      title: 'Category Management - Livora Admin',
      categories,
      currentPage: page,
      totalPages,
      totalCategories,
      search,
      sort,
      limit,
      startIndex: skip,
      success_msg,
      error_msg,
      layout: 'layouts/admin-layout',
    });
  } catch (err) {
    console.error('Error fetching categories:', err);
    req.session.error_msg = 'Failed to load categories. Please try again.';
    res.redirect('/admin/dashboard');
  }
};

export const getAddCategory = (req, res) => {
  res.render('admin/categories/add', {
    title: 'Add New Category - Livora Admin',
    layout: 'layouts/admin-layout',
  });
};

export const postAddCategory = async (req, res) => {
  try {
    const { name, description, status } = req.body;
    let imagePath = '';

    if (req.file) {
      const uploadResult = await cloudinaryService.uploadFromBuffer(req.file.buffer, 'categories');
      imagePath = uploadResult.secure_url;
    }

    const newCategory = new Category({
      name: name.trim(),
      description: description.trim(),
      image: imagePath,
      isListed: status === 'active',
      isDeleted: false,
    });

    await newCategory.save();

    req.session.success_msg = `Category "${newCategory.name}" added successfully!`;
    res.redirect('/admin/categories');
  } catch (err) {
    console.error('Error adding category:', err);
    req.session.error_msg = 'An error occurred while creating the category.';
    res.redirect('/admin/categories/add');
  }
};

export const getEditCategory = async (req, res) => {
  try {
    const category = await Category.findOne({ _id: req.params.id, isDeleted: false });
    if (!category) {
      req.session.error_msg = 'Category not found.';
      return res.redirect('/admin/categories');
    }

    const validationErrors = req.session.validationErrors || [];
    const oldInput = req.session.oldInput || {};
    delete req.session.validationErrors;
    delete req.session.oldInput;

    res.render('admin/categories/edit', {
      title: 'Edit Category - Livora Admin',
      category,
      validationErrors,
      oldInput,
      layout: 'layouts/admin-layout',
    });
  } catch (err) {
    console.error('Error loading edit category page:', err);
    req.session.error_msg = 'Category not found.';
    res.redirect('/admin/categories');
  }
};

export const postEditCategory = async (req, res) => {
  try {
    const categoryId = req.params.id;
    const category = await Category.findOne({ _id: categoryId, isDeleted: false });
    if (!category) {
      req.session.error_msg = 'Category not found.';
      return res.redirect('/admin/categories');
    }

    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      req.session.validationErrors = errors.array();
      req.session.oldInput = req.body;

      if (isAjaxRequest(req)) {
        return res.render('admin/categories/edit', {
          title: 'Edit Category - Livora Admin',
          category,
          validationErrors: errors.array(),
          oldInput: req.body,
          layout: 'layouts/admin-layout',
        });
      }

      return res.redirect(`/admin/categories/edit/${categoryId}`);
    }

    const { name, description, status } = req.body;

    category.name = name.trim();
    category.description = description.trim();
    category.isListed = status === 'active';

    if (req.file) {
      const uploadResult = await cloudinaryService.uploadFromBuffer(req.file.buffer, 'categories');
      category.image = uploadResult.secure_url;
    }

    await category.save();
    await offerService.syncAllProductOffers();

    req.session.success_msg = `Category "${category.name}" updated successfully!`;

    if (isAjaxRequest(req)) {
      return res.json({
        success: true,
        message: `Category "${category.name}" updated successfully!`,
        redirectUrl: '/admin/categories',
      });
    }

    return res.redirect('/admin/categories');
  } catch (err) {
    console.error('Error updating category:', err);
    req.session.error_msg = 'An error occurred while updating the category.';
    return res.redirect(`/admin/categories/edit/${req.params.id}`);
  }
};

export const softDeleteCategory = async (req, res) => {
  try {
    const category = await Category.findById(req.params.id);
    if (!category) {
      if (isAjaxRequest(req)) {
        return res.status(404).json({ success: false, message: 'Category not found.' });
      }
      req.session.error_msg = 'Category not found.';
      return res.redirect('/admin/categories');
    }

    category.isDeleted = true;
    category.isListed = false;
    await category.save();
    await offerService.syncAllProductOffers();

    if (isAjaxRequest(req)) {
      return res.json({
        success: true,
        message: `Category "${category.name}" deleted successfully.`,
      });
    }

    req.session.success_msg = `Category "${category.name}" deleted successfully.`;
    res.redirect('/admin/categories');
  } catch (err) {
    console.error('Error soft deleting category:', err);
    if (isAjaxRequest(req)) {
      return res
        .status(500)
        .json({ success: false, message: 'Unable to delete category. Please try again.' });
    }
    req.session.error_msg = 'Unable to delete category. Please try again.';
    res.redirect('/admin/categories');
  }
};

export const restoreCategory = async (req, res) => {
  try {
    const category = await Category.findById(req.params.id);
    if (!category) {
      if (isAjaxRequest(req)) {
        return res.status(404).json({ success: false, message: 'Category not found.' });
      }
      req.session.error_msg = 'Category not found.';
      return res.redirect('/admin/categories');
    }

    category.isDeleted = false;
    category.isListed = true;
    await category.save();
    await offerService.syncAllProductOffers();

    if (isAjaxRequest(req)) {
      return res.json({
        success: true,
        message: `Category "${category.name}" restored successfully.`,
      });
    }

    req.session.success_msg = `Category "${category.name}" restored successfully.`;
    res.redirect('/admin/categories');
  } catch (err) {
    console.error('Error restoring category:', err);
    if (isAjaxRequest(req)) {
      return res
        .status(500)
        .json({ success: false, message: 'Unable to restore category. Please try again.' });
    }
    req.session.error_msg = 'Unable to restore category. Please try again.';
    res.redirect('/admin/categories');
  }
};
