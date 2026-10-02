/**
 * Variant Service — Encapsulates business logic for product variants:
 * - Generating Cartesian product combinations
 * - Validating uniqueness of combinations
 * - Dynamic stock and availability helpers
 */

/**
 * Generate Cartesian product combinations of (Colors x Fabrics x Sizes).
 *
 * @param {string[]} colors - Selected colors
 * @param {string[]} fabrics - Selected fabrics
 * @param {string[]} sizes - Selected sizes
 * @param {number} defaultStock - Default stock per variant (default: 10)
 * @returns {Array<{ color: string, fabric: string, size: string, stock: number, status: string }>}
 */
export const generateCombinations = (colors = [], fabrics = [], sizes = [], defaultStock = 10) => {
  const combinations = [];
  const cleanColors = colors.map((c) => c.trim()).filter(Boolean);
  const cleanFabrics = fabrics.map((f) => f.trim()).filter(Boolean);
  const cleanSizes = sizes.map((s) => s.trim()).filter(Boolean);

  cleanColors.forEach((color) => {
    cleanFabrics.forEach((fabric) => {
      cleanSizes.forEach((size) => {
        const stock = Math.max(0, defaultStock);
        const status = stock > 0 ? 'Active' : 'Out of Stock';
        combinations.push({ color, fabric, size, stock, status });
      });
    });
  });

  return combinations;
};

/**
 * Check if a list of variant rows contains any duplicate (Color + Fabric + Size) combination.
 *
 * @param {Array<{ color: string, fabric: string, size: string }>} variantRows
 * @returns {{ valid: boolean, duplicateKey?: string }}
 */
export const validateUniqueVariants = (variantRows = []) => {
  const seen = new Set();
  for (let i = 0; i < variantRows.length; i++) {
    const r = variantRows[i];
    if (r.color && r.fabric && r.size) {
      const key = `${r.color.trim().toLowerCase()}_${r.fabric.trim().toLowerCase()}_${r.size.trim().toLowerCase()}`;
      if (seen.has(key)) {
        return { valid: false, duplicateKey: `${r.color} + ${r.fabric} + ${r.size}` };
      }
      seen.add(key);
    }
  }
  return { valid: true };
};

/**
 * Filter available fabrics for a given color from variant stocks.
 *
 * @param {Array} variantStocks
 * @param {string} selectedColor
 * @returns {string[]}
 */
export const getAvailableFabrics = (variantStocks = [], selectedColor = '') => {
  if (!selectedColor) return [];
  const fabrics = new Set();
  variantStocks.forEach((v) => {
    if (
      (v.color || '').toLowerCase() === selectedColor.toLowerCase() &&
      v.status === 'Active' &&
      v.stock > 0
    ) {
      if (v.fabric) fabrics.add(v.fabric);
    }
  });
  return Array.from(fabrics);
};

/**
 * Filter available sizes for a given color + fabric from variant stocks.
 *
 * @param {Array} variantStocks
 * @param {string} selectedColor
 * @param {string} selectedFabric
 * @returns {string[]}
 */
export const getAvailableSizes = (variantStocks = [], selectedColor = '', selectedFabric = '') => {
  if (!selectedColor || !selectedFabric) return [];
  const sizes = new Set();
  variantStocks.forEach((v) => {
    if (
      (v.color || '').toLowerCase() === selectedColor.toLowerCase() &&
      (v.fabric || '').toLowerCase() === selectedFabric.toLowerCase() &&
      v.status === 'Active' &&
      v.stock > 0
    ) {
      if (v.size) sizes.add(v.size);
    }
  });
  return Array.from(sizes);
};

/**
 * Find exact variant stock record.
 *
 * @param {Array} variantStocks
 * @param {string} color
 * @param {string} fabric
 * @param {string} size
 * @returns {{ stock: number, status: string } | null}
 */
export const checkStock = (variantStocks = [], color = '', fabric = '', size = '') => {
  const match = variantStocks.find(
    (v) =>
      (v.color || '').toLowerCase() === color.toLowerCase() &&
      (v.fabric || '').toLowerCase() === fabric.toLowerCase() &&
      (v.size || '').toLowerCase() === size.toLowerCase()
  );
  if (!match) return null;
  return { stock: match.stock, status: match.status };
};

/**
 * Resolve price and offerPrice for a specific product variant, falling back to product-level price if variant price is 0/unset.
 * @returns {{ price: number, offerPrice: number }}
 */
export const getVariantPricing = (product, color = '', size = '', fabric = '') => {
  if (!product) return { price: 0, offerPrice: 0 };
  const c = (color || '').trim().toLowerCase();
  const s = (size || '').trim().toLowerCase();
  const f = (fabric || '').trim().toLowerCase();

  let matchedVariant = null;
  if (product.variantRows && product.variantRows.length > 0) {
    matchedVariant = product.variantRows.find(
      (v) =>
        (v.color || '').trim().toLowerCase() === c &&
        (v.size || '').trim().toLowerCase() === s &&
        (v.fabric || '').trim().toLowerCase() === f
    );
  }
  if (!matchedVariant && product.variantStocks && product.variantStocks.length > 0) {
    matchedVariant = product.variantStocks.find(
      (v) =>
        (v.color || '').trim().toLowerCase() === c &&
        (v.size || '').trim().toLowerCase() === s &&
        (v.fabric || '').trim().toLowerCase() === f
    );
  }

  if (matchedVariant && typeof matchedVariant.price === 'number' && matchedVariant.price > 0) {
    return {
      price: matchedVariant.price,
      offerPrice: typeof matchedVariant.offerPrice === 'number' ? matchedVariant.offerPrice : 0,
    };
  }
  return {
    price: typeof product.price === 'number' ? product.price : 0,
    offerPrice: typeof product.offerPrice === 'number' ? product.offerPrice : 0,
  };
};

/**
 * Legacy single-numeric price helper for a specific product variant.
 */
export const getVariantPrice = (product, color = '', size = '', fabric = '') => {
  const pricing = getVariantPricing(product, color, size, fabric);
  return pricing.price;
};
