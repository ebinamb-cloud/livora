import mongoose from 'mongoose';

const variantRowSchema = new mongoose.Schema(
  {
    color: { type: String, default: '' },
    fabric: { type: String, default: '' },
    size: { type: String, default: '' },
    price: { type: Number, default: 0 },
    offerPrice: { type: Number, default: undefined },
    stock: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['Active', 'Out of Stock', 'Disabled'],
      default: 'Active',
    },
  },
  { _id: false }
);

const colorImageSchema = new mongoose.Schema(
  {
    color: { type: String, default: '' },
    images: { type: [{ url: { type: String }, publicId: { type: String } }], default: [] },
  },
  { _id: false }
);

const variantSizeSchema = new mongoose.Schema(
  {
    size: { type: String, default: '' },
    stock: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['Active', 'Out of Stock', 'Disabled'],
      default: 'Active',
    },
  },
  { _id: false }
);

const colorVariantSchema = new mongoose.Schema(
  {
    color: { type: String, default: '' },
    fabric: { type: String, default: '' },
    images: { type: [String], default: [] },
    sizes: { type: [variantSizeSchema], default: [] },
  },
  { _id: false }
);

const variantStockSchema = new mongoose.Schema(
  {
    color: { type: String, default: '' },
    size: { type: String, default: '' },
    fabric: { type: String, default: '' },
    price: { type: Number, default: 0 },
    offerPrice: { type: Number, default: undefined },
    stock: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['Active', 'Out of Stock', 'Disabled'],
      default: 'Active',
    },
    sku: { type: String, default: '' },
  },
  { _id: false }
);

const productSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Product name is required'],
      trim: true,
      minlength: [3, 'Product name must be at least 3 characters long'],
      maxlength: [100, 'Product name cannot exceed 100 characters'],
    },
    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Category',
      required: [true, 'Category is required'],
    },
    description: {
      type: String,
      required: [true, 'Description is required'],
      trim: true,
      minlength: [10, 'Description must be at least 10 characters long'],
      maxlength: [2000, 'Description cannot exceed 2000 characters'],
    },
    brand: {
      type: String,
      default: 'Livora',
      trim: true,
    },
    price: {
      type: Number,
      default: 0,
      min: [0, 'Price cannot be negative'],
    },
    offerPrice: {
      type: Number,
      default: undefined,
      min: [0, 'Offer price cannot be negative'],
    },
    productOffer: {
      type: Number,
      default: 0,
      min: [0, 'Offer percentage cannot be negative'],
      max: [100, 'Offer percentage cannot exceed 100%'],
    },
    stock: {
      type: Number,
      required: [true, 'Stock quantity is required'],
      min: [0, 'Stock cannot be negative'],
      validate: {
        validator: Number.isInteger,
        message: 'Stock must be an integer',
      },
    },
    images: {
      type: [{ url: { type: String }, publicId: { type: String } }],
      default: [],
    },

    variantRows: { type: [variantRowSchema], default: [] },

    colorImages: { type: [colorImageSchema], default: [] },

    colors: { type: [String], default: [] },
    sizes: { type: [String], default: [] },
    fabrics: { type: [String], default: [] },

    colorVariants: { type: [colorVariantSchema], default: [] },

    variantStocks: { type: [variantStockSchema], default: [] },

    isListed: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
  },
  { timestamps: true }
);

// ── Pre-save: derive everything from variantRows (new) or colorVariants (legacy) ─
productSchema.pre('save', function () {
  const colorsSet = new Set();
  const sizesSet = new Set();
  const fabricsSet = new Set();
  let flatStocks = [];

  if (this.variantRows && this.variantRows.length > 0) {
    for (const row of this.variantRows) {
      const color = row.color || '';
      const fabric = row.fabric || '';
      const size = row.size || '';
      const price = typeof row.price === 'number' ? row.price : 0;
      const rawOffer = row.offerPrice;
      const parsedOffer =
        typeof rawOffer === 'number'
          ? rawOffer
          : rawOffer !== undefined && rawOffer !== null && String(rawOffer).trim() !== ''
            ? parseFloat(rawOffer)
            : undefined;
      const offerPrice =
        typeof parsedOffer === 'number' && !isNaN(parsedOffer) && parsedOffer > 0
          ? parsedOffer
          : undefined;
      const stock = typeof row.stock === 'number' ? row.stock : 0;

      if (color) colorsSet.add(color);
      if (fabric) fabricsSet.add(fabric);
      if (size) sizesSet.add(size);

      let status = row.status || 'Active';
      if (status === 'Active' && stock === 0) status = 'Out of Stock';
      if (status === 'Out of Stock' && stock > 0) status = 'Active';
      row.status = status;
      if (offerPrice !== undefined) {
        row.offerPrice = offerPrice;
      } else {
        row.offerPrice = undefined;
      }

      const stockItem = { color, fabric, size, price, stock, status, sku: '' };
      if (offerPrice !== undefined) stockItem.offerPrice = offerPrice;
      flatStocks.push(stockItem);
    }

    const firstActive =
      this.variantRows.find((r) => r.status !== 'Disabled') || this.variantRows[0];
    if (firstActive) {
      this.price = firstActive.price || 0;
      const firstOffer =
        typeof firstActive.offerPrice === 'number' && firstActive.offerPrice > 0
          ? firstActive.offerPrice
          : undefined;
      this.offerPrice = firstOffer !== undefined ? firstOffer : this.offerPrice;
    }
  } else if (this.colorVariants && this.colorVariants.length > 0) {
    for (const group of this.colorVariants) {
      const color = group.color || '';
      const fabric = group.fabric || '';
      if (color) colorsSet.add(color);
      if (fabric) fabricsSet.add(fabric);

      for (const sizeEntry of group.sizes) {
        const size = sizeEntry.size || '';
        const price = typeof sizeEntry.price === 'number' ? sizeEntry.price : 0;
        const rawOffer = sizeEntry.offerPrice;
        const parsedOffer =
          typeof rawOffer === 'number'
            ? rawOffer
            : rawOffer !== undefined && rawOffer !== null && String(rawOffer).trim() !== ''
              ? parseFloat(rawOffer)
              : undefined;
        const offerPrice =
          typeof parsedOffer === 'number' && !isNaN(parsedOffer) && parsedOffer > 0
            ? parsedOffer
            : undefined;
        const stock = sizeEntry.stock || 0;
        let status = sizeEntry.status || 'Active';
        if (status === 'Active' && stock === 0) status = 'Out of Stock';
        if (status === 'Out of Stock' && stock > 0) status = 'Active';
        if (size) sizesSet.add(size);
        const stockItem = { color, fabric, size, price, stock, status, sku: '' };
        if (offerPrice !== undefined) stockItem.offerPrice = offerPrice;
        flatStocks.push(stockItem);
      }
    }

    if (flatStocks.length > 0) {
      this.price = flatStocks[0].price || 0;
      const firstOffer =
        typeof flatStocks[0].offerPrice === 'number' && flatStocks[0].offerPrice > 0
          ? flatStocks[0].offerPrice
          : undefined;
      this.offerPrice = firstOffer !== undefined ? firstOffer : this.offerPrice;
    }
  }

  this.variantStocks = flatStocks;
  this.colors = Array.from(colorsSet);
  this.sizes = Array.from(sizesSet);
  this.fabrics = Array.from(fabricsSet);

  if (
    this.colorImages &&
    this.colorImages.length > 0 &&
    this.colorImages[0].images &&
    this.colorImages[0].images.length > 0
  ) {
    this.images = [...this.colorImages[0].images];
  }

  this.stock = flatStocks.reduce((sum, v) => sum + (v.status !== 'Disabled' ? v.stock : 0), 0);
});

productSchema.index({ name: 1 });
productSchema.index({ category: 1 });

export default mongoose.model('Product', productSchema);
