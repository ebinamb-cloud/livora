import { body } from 'express-validator';
import Product from '../../models/Product.js';
import Category from '../../models/Category.js';
import mongoose from 'mongoose';

const escapeRegex = (string) => string.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');

function toArray(val) {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

// ── Shared field validators ─────────────────────────────────────────────────

const nameValidator = (isEdit = false) =>
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Product name is required.')
    .bail()
    .custom((v) => {
      if (!v || !v.trim()) throw new Error('Product name cannot consist of only spaces.');
      if (!/[a-zA-Z]/.test(v))
        throw new Error(
          'Product name must contain letters and cannot consist of only numbers or special characters.'
        );
      return true;
    })
    .bail()
    .isLength({ min: 3, max: 100 })
    .withMessage('Product name must be between 3 and 100 characters.')
    .bail()
    .custom(async (value, { req }) => {
      const query = {
        name: { $regex: new RegExp('^' + escapeRegex(value.trim()) + '$', 'i') },
        isDeleted: false,
      };
      if (isEdit) query._id = { $ne: req.params.id };
      const existing = await Product.findOne(query);
      if (existing) throw new Error('Product with this name already exists.');
      return true;
    });

const categoryValidator = () =>
  body('category')
    .notEmpty()
    .withMessage('Category selection is required.')
    .bail()
    .custom(async (value) => {
      if (!mongoose.Types.ObjectId.isValid(value)) throw new Error('Invalid category selected.');
      const cat = await Category.findOne({ _id: value, isDeleted: false });
      if (!cat) throw new Error('Selected category does not exist.');
      return true;
    });

const descriptionValidator = () =>
  body('description')
    .trim()
    .notEmpty()
    .withMessage('Description is required.')
    .bail()
    .custom((v) => {
      if (!v || !v.trim()) throw new Error('Description cannot consist of only spaces.');
      if (!/[a-zA-Z]/.test(v))
        throw new Error(
          'Description must contain meaningful letters and cannot consist of only numbers or special characters.'
        );
      return true;
    })
    .bail()
    .isLength({ min: 10, max: 1000 })
    .withMessage('Description must be between 10 and 1000 characters.');

const priceValidator = () =>
  body('price')
    .notEmpty()
    .withMessage('Price is required.')
    .bail()
    .isFloat({ gt: 0, max: 1000000 })
    .withMessage('Price must be greater than 0 and up to 10,00,000.')
    .bail()
    .custom((v) => {
      const strVal = String(v).trim();
      if (!/^\d+(\.\d{1,2})?$/.test(strVal))
        throw new Error('Price can have at most 2 decimal places.');
      return true;
    });

const offerPriceValidator = () =>
  body('offerPrice')
    .optional({ checkFalsy: true })
    .custom((value, { req }) => {
      const rawOffer = value !== undefined && value !== null ? String(value).trim() : '';
      if (rawOffer !== '' && rawOffer !== '0' && rawOffer !== '0.00' && rawOffer !== '0.0') {
        const offerVal = parseFloat(rawOffer);
        if (isNaN(offerVal) || offerVal <= 0 || offerVal > 1000000) {
          throw new Error('Offer price must be a positive number up to 10,00,000.');
        }
        if (!/^\d+(\.\d{1,2})?$/.test(rawOffer))
          throw new Error('Offer price can have at most 2 decimal places.');
        const price = parseFloat(req.body.price);
        if (!isNaN(price) && offerVal > price) {
          throw new Error('Offer price cannot be greater than product price.');
        }
      }
      return true;
    });

const stockValidator = (isEdit = false) =>
  body('stock')
    .notEmpty()
    .withMessage('Stock quantity is required.')
    .bail()
    .custom((v) => {
      const strVal = String(v).trim();
      if (!/^\d+$/.test(strVal)) throw new Error('Stock must be a whole number.');
      const intVal = parseInt(strVal, 10);
      const minStock = isEdit ? 0 : 5;
      if (isNaN(intVal) || intVal < minStock || intVal > 50000) {
        throw new Error(
          isEdit ? 'Stock must be between 0 and 50,000.' : 'Stock must be between 5 and 50,000.'
        );
      }
      return true;
    });

const statusValidator = () =>
  body('status')
    .notEmpty()
    .withMessage('Status is required.')
    .bail()
    .isIn(['active', 'inactive'])
    .withMessage('Status must be active or inactive.');

// ── Flat variant rows validator ──────────────────────────────────────────────
const variantRowsValidator = () =>
  body().custom((value, { req }) => {
    const colors = toArray(req.body['variantRowColor[]'] || req.body.variantRowColor);
    const fabrics = toArray(req.body['variantRowFabric[]'] || req.body.variantRowFabric);
    const sizes = toArray(req.body['variantRowSize[]'] || req.body.variantRowSize);
    const prices = toArray(req.body['variantRowPrice[]'] || req.body.variantRowPrice);
    const offerPrices = toArray(
      req.body['variantRowOfferPrice[]'] || req.body.variantRowOfferPrice
    );
    const stocks = toArray(req.body['variantRowStock[]'] || req.body.variantRowStock);

    const len = Math.min(colors.length, fabrics.length, sizes.length);
    if (len === 0) {
      throw new Error('Add at least one variant combination.');
    }

    const seenCombos = new Set();

    for (let i = 0; i < len; i++) {
      const color = (colors[i] || '').trim();
      const fabric = (fabrics[i] || '').trim();
      const size = (sizes[i] || '').trim();
      const priceStr = String(
        prices[i] !== undefined && prices[i] !== null ? prices[i] : ''
      ).trim();
      const rawOffer =
        offerPrices[i] !== undefined && offerPrices[i] !== null
          ? String(offerPrices[i]).trim()
          : '';
      const offerPriceStr =
        rawOffer !== '' && rawOffer !== '0' && rawOffer !== '0.00' && rawOffer !== '0.0'
          ? rawOffer
          : '';
      const stockStr = String(stocks[i] !== undefined ? stocks[i] : '0').trim();

      if (!color) throw new Error(`Variant #${i + 1}: Please select a color.`);
      if (color.length < 2 || color.length > 30 || !/[a-zA-Z]/.test(color)) {
        throw new Error(
          `Variant #${i + 1}: Color name "${color}" must be between 2 and 30 characters and contain letters.`
        );
      }

      if (!fabric) throw new Error(`Variant #${i + 1}: Please select a fabric.`);
      if (fabric.length < 2 || fabric.length > 50 || !/[a-zA-Z]/.test(fabric)) {
        throw new Error(
          `Variant #${i + 1}: Fabric name "${fabric}" must be between 2 and 50 characters and contain letters.`
        );
      }

      if (!size) throw new Error(`Variant #${i + 1}: Please select a size.`);
      if (size.length > 20 || !/[a-zA-Z0-9]/.test(size)) {
        throw new Error(`Variant #${i + 1}: Size "${size}" must be valid and up to 20 characters.`);
      }

      if (!priceStr) {
        throw new Error(`Variant #${i + 1}: Price is required.`);
      }
      const priceVal = parseFloat(priceStr);
      if (isNaN(priceVal) || priceVal <= 0 || priceVal > 1000000) {
        throw new Error(
          `Variant #${i + 1}: Price must be a positive number greater than 0 up to 10,00,000.`
        );
      }
      if (!/^\d+(\.\d{1,2})?$/.test(priceStr)) {
        throw new Error(`Variant #${i + 1}: Price can have at most 2 decimal places.`);
      }

      if (offerPriceStr !== '') {
        const offerVal = parseFloat(offerPriceStr);
        if (isNaN(offerVal) || offerVal <= 0 || offerVal > 1000000) {
          throw new Error(
            `Variant #${i + 1}: Offer price must be a positive number up to 10,00,000.`
          );
        }
        if (!/^\d+(\.\d{1,2})?$/.test(offerPriceStr)) {
          throw new Error(`Variant #${i + 1}: Offer price can have at most 2 decimal places.`);
        }
        if (offerVal > priceVal) {
          throw new Error(`Variant #${i + 1}: Offer price cannot be greater than variant price.`);
        }
      }

      if (!/^\d+$/.test(stockStr)) {
        throw new Error(`Variant #${i + 1}: Stock must be a whole number.`);
      }
      const stockVal = parseInt(stockStr, 10);
      if (isNaN(stockVal) || stockVal < 0 || stockVal > 50000) {
        throw new Error(`Variant #${i + 1}: Stock must be between 0 and 50,000.`);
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
  body().custom((value, { req }) => {
    const colors = toArray(req.body['variantRowColor[]'] || req.body.variantRowColor);
    const uniqueColors = Array.from(new Set(colors.map((c) => (c || '').trim()).filter(Boolean)));

    if (uniqueColors.length === 0) return true;

    // Extract uploaded and existing color images
    const files = req.files || [];
    const body = req.body || {};

    uniqueColors.forEach((color) => {
      let totalImages = 0;

      // Check uploaded files
      if (Array.isArray(files)) {
        files.forEach((f) => {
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
      Object.keys(body).forEach((key) => {
        const matchColorKey = key.match(/^colorImageColor_(\d+)$/);
        if (matchColorKey) {
          const cIdx = matchColorKey[1];
          const colorName = (body[key] || '').trim();
          if (colorName.toLowerCase() === color.toLowerCase()) {
            const existing = toArray(
              body[`existingColorImages_${cIdx}[]`] || body[`existingColorImages_${cIdx}`]
            );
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

export const addProductValidation = [
  nameValidator(false),
  categoryValidator(),
  descriptionValidator(),
  stockValidator(false),
  statusValidator(),
  variantRowsValidator(),
  colorImagesValidator(),
];

export const editProductValidation = [
  nameValidator(true),
  categoryValidator(),
  descriptionValidator(),
  stockValidator(true),
  statusValidator(),
  variantRowsValidator(),
  colorImagesValidator(),
];
