const mongoose = require('mongoose');

// ── Flat variant row: one Color + Fabric + Size + Stock combination ────────────
const variantRowSchema = new mongoose.Schema(
  {
    color:  { type: String, default: '' },
    fabric: { type: String, default: '' },
    size:   { type: String, default: '' },
    stock:  { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['Active', 'Out of Stock', 'Disabled'],
      default: 'Active'
    }
  },
  { _id: false }
);

// ── Per-color image gallery ───────────────────────────────────────────────────
const colorImageSchema = new mongoose.Schema(
  {
    color:  { type: String, default: '' },
    images: { type: [{ url: { type: String }, publicId: { type: String } }], default: [] }
  },
  { _id: false }
);

// ── Legacy size entry (kept for backward compat with old colorVariants data) ──
const variantSizeSchema = new mongoose.Schema(
  {
    size:   { type: String, default: '' },
    stock:  { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['Active', 'Out of Stock', 'Disabled'],
      default: 'Active'
    }
  },
  { _id: false }
);

// ── Legacy color-group schema (kept for backward compat only) ─────────────────
const colorVariantSchema = new mongoose.Schema(
  {
    color:  { type: String, default: '' },
    fabric: { type: String, default: '' },
    images: { type: [String], default: [] },
    sizes:  { type: [variantSizeSchema], default: [] }
  },
  { _id: false }
);

// ── Flat variant stock record (auto-derived; used by cart/wishlist/order) ─────
const variantStockSchema = new mongoose.Schema(
  {
    color:  { type: String, default: '' },
    size:   { type: String, default: '' },
    fabric: { type: String, default: '' },
    stock:  { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['Active', 'Out of Stock', 'Disabled'],
      default: 'Active'
    },
    sku: { type: String, default: '' }
  },
  { _id: false }
);

// ── Product Schema ─────────────────────────────────────────────────────────────
const productSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Product name is required'],
      trim: true,
      minlength: [3, 'Product name must be at least 3 characters long'],
      maxlength: [100, 'Product name cannot exceed 100 characters']
    },
    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Category',
      required: [true, 'Category is required']
    },
    description: {
      type: String,
      required: [true, 'Description is required'],
      trim: true,
      minlength: [10, 'Description must be at least 10 characters long'],
      maxlength: [2000, 'Description cannot exceed 2000 characters']
    },
    brand: {
      type: String,
      default: 'Livora',
      trim: true
    },
    price: {
      type: Number,
      required: [true, 'Regular price is required'],
      min: [0, 'Price cannot be negative']
    },
    offerPrice: {
      type: Number,
      default: 0,
      min: [0, 'Offer price cannot be negative']
    },
    stock: {
      type: Number,
      required: [true, 'Stock quantity is required'],
      min: [0, 'Stock cannot be negative'],
      validate: {
        validator: Number.isInteger,
        message: 'Stock must be an integer'
      }
    },
    images: {
      type: [{ url: { type: String }, publicId: { type: String } }],
      default: []
    },

    // ── NEW: flat variant rows (each = independent Color + Fabric + Size + Stock) ──
    variantRows:  { type: [variantRowSchema],  default: [] },

    // ── NEW: per-color image galleries ───────────────────────────────────────────
    colorImages:  { type: [colorImageSchema],  default: [] },

    // ── Legacy flat arrays (derived from variantRows; kept for cart/wishlist compat) ─
    colors:  { type: [String], default: [] },
    sizes:   { type: [String], default: [] },
    fabrics: { type: [String], default: [] },

    // ── Legacy grouped variant structure (kept for backward compat only) ──────────
    colorVariants: { type: [colorVariantSchema], default: [] },

    // ── Flat variant stock records — auto-derived on save ────────────────────────
    variantStocks: { type: [variantStockSchema], default: [] },

    isListed:  { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false }
  },
  { timestamps: true }
);

// ── Pre-save: derive everything from variantRows (new) or colorVariants (legacy) ─
productSchema.pre('save', function () {
  const colorsSet  = new Set();
  const sizesSet   = new Set();
  const fabricsSet = new Set();
  let   flatStocks = [];

  if (this.variantRows && this.variantRows.length > 0) {
    // ── New flat-row path ────────────────────────────────────────────────────
    for (const row of this.variantRows) {
      const color  = row.color  || '';
      const fabric = row.fabric || '';
      const size   = row.size   || '';
      const stock  = typeof row.stock === 'number' ? row.stock : 0;

      if (color)  colorsSet.add(color);
      if (fabric) fabricsSet.add(fabric);
      if (size)   sizesSet.add(size);

      // Auto-fix status
      let status = row.status || 'Active';
      if (status === 'Active'       && stock === 0) status = 'Out of Stock';
      if (status === 'Out of Stock' && stock > 0)   status = 'Active';
      row.status = status;

      flatStocks.push({ color, fabric, size, stock, status, sku: '' });
    }
  } else if (this.colorVariants && this.colorVariants.length > 0) {
    // ── Legacy grouped-card path (backward compat) ───────────────────────────
    for (const group of this.colorVariants) {
      const color  = group.color  || '';
      const fabric = group.fabric || '';
      if (color)  colorsSet.add(color);
      if (fabric) fabricsSet.add(fabric);

      for (const sizeEntry of group.sizes) {
        const size  = sizeEntry.size  || '';
        const stock = sizeEntry.stock || 0;
        let   status = sizeEntry.status || 'Active';
        if (status === 'Active'       && stock === 0) status = 'Out of Stock';
        if (status === 'Out of Stock' && stock > 0)   status = 'Active';
        if (size) sizesSet.add(size);
        flatStocks.push({ color, fabric, size, stock, status, sku: '' });
      }
    }
  }

  this.variantStocks = flatStocks;
  this.colors  = Array.from(colorsSet);
  this.sizes   = Array.from(sizesSet);
  this.fabrics = Array.from(fabricsSet);

  // Sync main images array with first available color gallery if present
  if (this.colorImages && this.colorImages.length > 0 && this.colorImages[0].images && this.colorImages[0].images.length > 0) {
    this.images = [...this.colorImages[0].images];
  }

  // Recalculate total product stock
  this.stock = flatStocks.reduce(
    (sum, v) => sum + (v.status !== 'Disabled' ? v.stock : 0),
    0
  );
});

productSchema.index({ name: 1 });
productSchema.index({ category: 1 });

module.exports = mongoose.model('Product', productSchema);
