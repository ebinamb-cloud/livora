const Category = require('../models/Category');
const { isAjaxRequest } = require('../utils/httpHelpers');
const cloudinaryService = require('../services/cloudinaryService');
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

// GET /admin/categories
exports.getCategories = async (req, res) => {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = 5;
    const skip = (page - 1) * limit;
    const search = (req.query.search || '').trim();
    const sort = req.query.sort || 'newest';
    const showDeleted = req.query.showDeleted === 'true';

    const query = {};
    if (search) {
      const searchRegex = new RegExp(escapeRegex(search), 'i');
      query.$or = [
        { name: searchRegex },
        { description: searchRegex }
      ];
    }

    const totalCategories = await Category.countDocuments(query);
    const totalPages = Math.ceil(totalCategories / limit) || 1;

    const categories = await Category.find(query)
      .sort(getSortObject(sort))
      .skip(skip)
      .limit(limit);

    res.render('admin/categories/index', {
      title: 'Category Management - Livora Admin',
      categories,
      currentPage: page,
      totalPages,
      totalCategories,
      search,
      sort,
      showDeleted,
      limit,
      startIndex: skip,
      layout: 'layouts/admin-layout'
    });
  } catch (err) {
    console.error('Error fetching categories:', err);
    req.session.error_msg = 'Failed to load categories. Please try again.';
    res.redirect('/admin/dashboard');
  }
};

// GET /admin/categories/add
exports.getAddCategory = (req, res) => {
  res.render('admin/categories/add', {
    title: 'Add New Category - Livora Admin',
    layout: 'layouts/admin-layout'
  });
};

// POST /admin/categories/add
exports.postAddCategory = async (req, res) => {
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
      isDeleted: false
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

// GET /admin/categories/edit/:id
exports.getEditCategory = async (req, res) => {
  try {
    const category = await Category.findOne({ _id: req.params.id, isDeleted: false });
    if (!category) {
      req.session.error_msg = 'Category not found.';
      return res.redirect('/admin/categories');
    }

    res.render('admin/categories/edit', {
      title: 'Edit Category - Livora Admin',
      category,
      layout: 'layouts/admin-layout'
    });
  } catch (err) {
    console.error('Error loading edit category page:', err);
    req.session.error_msg = 'Category not found.';
    res.redirect('/admin/categories');
  }
};

// POST /admin/categories/edit/:id
exports.postEditCategory = async (req, res) => {
  try {
    const category = await Category.findOne({ _id: req.params.id, isDeleted: false });
    if (!category) {
      req.session.error_msg = 'Category not found.';
      return res.redirect('/admin/categories');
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

    req.session.success_msg = `Category "${category.name}" updated successfully!`;
    res.redirect('/admin/categories');
  } catch (err) {
    console.error('Error updating category:', err);
    req.session.error_msg = 'An error occurred while updating the category.';
    res.redirect(`/admin/categories/edit/${req.params.id}`);
  }
};

// POST /admin/categories/delete/:id (Soft Delete)
exports.softDeleteCategory = async (req, res) => {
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

    if (isAjaxRequest(req)) {
      return res.json({ success: true, message: `Category "${category.name}" deleted successfully.` });
    }

    req.session.success_msg = `Category "${category.name}" deleted successfully.`;
    res.redirect('/admin/categories');
  } catch (err) {
    console.error('Error soft deleting category:', err);
    if (isAjaxRequest(req)) {
      return res.status(500).json({ success: false, message: 'Server error while deleting category.' });
    }
    req.session.error_msg = 'Failed to delete category.';
    res.redirect('/admin/categories');
  }
};

// POST /admin/categories/restore/:id
exports.restoreCategory = async (req, res) => {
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

    if (isAjaxRequest(req)) {
      return res.json({ success: true, message: `Category "${category.name}" restored successfully.` });
    }

    req.session.success_msg = `Category "${category.name}" restored successfully.`;
    res.redirect('/admin/categories');
  } catch (err) {
    console.error('Error restoring category:', err);
    if (isAjaxRequest(req)) {
      return res.status(500).json({ success: false, message: 'Server error while restoring category.' });
    }
    req.session.error_msg = 'Failed to restore category.';
    res.redirect('/admin/categories');
  }
};
