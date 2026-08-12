const { body } = require('express-validator');
const Product  = require('../models/Product');
const Category = require('../models/Category');
const mongoose = require('mongoose');

const escapeRegex = (string) => string.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');

function toArray(val) {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

// ── Shared field validators ─────────────────────────────────────────────────

const nameValidator = (isEdit = false) =>
  body('name')
    .trim()
    .notEmpty().withMessage('Product name is required.').bail()
    .custom(v => {
      if (!v || !v.trim()) throw new Error('Product name cannot consist of only spaces.');
      return true;
    }).bail()
    .isLength({ min: 3, max: 100 }).withMessage('Product name must be between 3 and 100 characters.').bail()
    .custom(async (value, { req }) => {
      const query = {
        name: { $regex: new RegExp('^' + escapeRegex(value.trim()) + '$', 'i') },
        isDeleted: false
      };
      if (isEdit) query._id = { $ne: req.params.id };
      const existing = await Product.findOne(query);
      if (existing) throw new Error('Product with this name already exists.');
      return true;
    });

const categoryValidator = () =>
  body('category')
    .notEmpty().withMessage('Category is required.').bail()
    .custom(async (value) => {
      if (!mongoose.Types.ObjectId.isValid(value)) throw new Error('Invalid category selected.');
      const cat = await Category.findOne({ _id: value, isDeleted: false });
      if (!cat) throw new Error('Selected category does not exist.');
      return true;
    });

const descriptionValidator = () =>
  body('description')
    .trim()
    .notEmpty().withMessage('Description is required.').bail()
    .isLength({ min: 10, max: 2000 }).withMessage('Description must be between 10 and 2000 characters.');

const priceValidator = () =>
  body('price')
    .notEmpty().withMessage('Price is required.').bail()
    .isFloat({ gt: 0 }).withMessage('Price must be a positive number greater than 0.');

const offerPriceValidator = () =>
  body('offerPrice')
    .optional({ checkFalsy: true })
    .isFloat({ min: 0 }).withMessage('Offer price cannot be negative.').bail()
    .custom((value, { req }) => {
      const price = parseFloat(req.body.price);
      const offer = parseFloat(value);
      if (!isNaN(price) && !isNaN(offer) && offer > price) {
        throw new Error('Offer price cannot be greater than regular price.');
      }
      return true;
    });

const stockValidator = () =>
  body('stock')
    .notEmpty().withMessage('Stock quantity is required.').bail()
    .isInt({ min: 0 }).withMessage('Stock must be a non-negative integer (0 or greater).');

const statusValidator = () =>
  body('status')
    .notEmpty().withMessage('Status is required.').bail()
    .isIn(['active', 'inactive']).withMessage('Status must be active or inactive.');

// ── Flat variant rows validator ──────────────────────────────────────────────
const variantRowsValidator = () =>
  body()
    .custom((value, { req }) => {
      const colors  = toArray(req.body['variantRowColor[]']  || req.body.variantRowColor);
      const fabrics = toArray(req.body['variantRowFabric[]'] || req.body.variantRowFabric);
      const sizes   = toArray(req.body['variantRowSize[]']   || req.body.variantRowSize);
      const stocks  = toArray(req.body['variantRowStock[]']  || req.body.variantRowStock);

      const len = Math.min(colors.length, fabrics.length, sizes.length);
      if (len === 0) {
        throw new Error('Add at least one variant combination.');
      }

      const seenCombos = new Set();

      for (let i = 0; i < len; i++) {
        const color  = (colors[i]  || '').trim();
        const fabric = (fabrics[i] || '').trim();
        const size   = (sizes[i]   || '').trim();
        const stockVal = parseInt(stocks[i] || '0', 10);

        if (!color)  throw new Error(`Variant #${i + 1}: Please select a color.`);
        if (!fabric) throw new Error(`Variant #${i + 1}: Please select a fabric.`);
        if (!size)   throw new Error(`Variant #${i + 1}: Please select a size.`);
        if (isNaN(stockVal) || stockVal < 0) {
          throw new Error(`Variant #${i + 1}: Stock cannot be negative.`);
        }

        const comboKey = `${color.toLowerCase()}_${fabric.toLowerCase()}_${size.toLowerCase()}`;
        if (seenCombos.has(comboKey)) {
          throw new Error(`Duplicate variant combination: ${color} + ${fabric} + ${size}`);
        }
        seenCombos.add(comboKey);
      }
      return true;
    });

// ── Color-specific images validator ──────────────────────────────────────────
const colorImagesValidator = () =>
  body()
    .custom((value, { req }) => {
      const colors  = toArray(req.body['variantRowColor[]']  || req.body.variantRowColor);
      const uniqueColors = Array.from(new Set(colors.map(c => (c || '').trim()).filter(Boolean)));

      if (uniqueColors.length === 0) return true;

      // Extract uploaded and existing color images
      const files = req.files || [];
      const body = req.body || {};

      uniqueColors.forEach(color => {
        let totalImages = 0;

        // Check uploaded files
        if (Array.isArray(files)) {
          files.forEach(f => {
            const match = f.fieldname.match(/^colorImages_(\d+)$/);
            if (match) {
              const cIdx = match[1];
              const colorName = (body[`colorImageColor_${cIdx}`] || '').trim();
              if (colorName.toLowerCase() === color.toLowerCase()) {
                totalImages++;
              }
            }
          });
        }

        // Check existing images (in edit mode)
        Object.keys(body).forEach(key => {
          const matchColorKey = key.match(/^colorImageColor_(\d+)$/);
          if (matchColorKey) {
            const cIdx = matchColorKey[1];
            const colorName = (body[key] || '').trim();
            if (colorName.toLowerCase() === color.toLowerCase()) {
              const existing = toArray(body[`existingColorImages_${cIdx}[]`] || body[`existingColorImages_${cIdx}`]);
              totalImages += existing.length;
            }
          }
        });

        if (totalImages < 2) {
          throw new Error(`Color "${color}" requires at least 2 images. Currently: ${totalImages}`);
        }
        if (totalImages > 5) {
          throw new Error(`Color "${color}" can have at most 5 images. Currently: ${totalImages}`);
        }
      });

      return true;
    });

// ── Exported validators ─────────────────────────────────────────────────────

exports.addProductValidation = [
  nameValidator(false),
  categoryValidator(),
  descriptionValidator(),
  priceValidator(),
  offerPriceValidator(),
  stockValidator(),
  statusValidator(),
  variantRowsValidator(),
  colorImagesValidator()
];

exports.editProductValidation = [
  nameValidator(true),
  categoryValidator(),
  descriptionValidator(),
  priceValidator(),
  offerPriceValidator(),
  stockValidator(),
  statusValidator(),
  variantRowsValidator(),
  colorImagesValidator()
];
