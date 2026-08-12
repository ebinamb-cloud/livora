const multer = require('multer');
const path = require('path');
const fs = require('fs');

const createStorage = (subfolder, prefix) => {
  return multer.diskStorage({
    destination: function (req, file, cb) {
      const dir = path.join(__dirname, '../../resources/uploads', subfolder);
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: function (req, file, cb) {
      const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
      const ext = path.extname(file.originalname) || '.jpg';
      cb(null, prefix + '-' + uniqueSuffix + ext);
    }
  });
};

const fileFilter = (req, file, cb) => {
  const allowedTypes = /jpeg|jpg|png|webp/;
  const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
  const mimetype = allowedTypes.test(file.mimetype) || file.mimetype.startsWith('image/');

  if (extname && mimetype) {
    return cb(null, true);
  } else {
    cb(new Error('Only jpg, jpeg, png, and webp image files are allowed'));
  }
};

const profileUpload = multer({
  storage: createStorage('users', 'profile'),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: fileFilter
});

const categoryUpload = multer({
  storage: createStorage('categories', 'category'),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: fileFilter
});

const productUpload = multer({
  storage: createStorage('products', 'product'),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: fileFilter
});

exports.uploadProfileImage = (req, res, next) => {
  const uploadSingle = profileUpload.single('profileImage');
  uploadSingle(req, res, function (err) {
    if (err instanceof multer.MulterError) {
      req.session.error_msg = err.message;
      return res.redirect('/profile/edit');
    } else if (err) {
      req.session.error_msg = err.message;
      return res.redirect('/profile/edit');
    }
    next();
  });
};

exports.uploadCategoryImage = (req, res, next) => {
  const uploadSingle = categoryUpload.single('categoryImage');
  uploadSingle(req, res, function (err) {
    if (err instanceof multer.MulterError) {
      req.session.error_msg = 'Image upload error: ' + err.message;
      const redirectPath = req.get('Referrer') || '/admin/categories';
      return res.redirect(redirectPath);
    } else if (err) {
      req.session.error_msg = err.message;
      const redirectPath = req.get('Referrer') || '/admin/categories';
      return res.redirect(redirectPath);
    }
    next();
  });
};

exports.uploadProductImages = (req, res, next) => {
  // Use .any() so both 'productImages' and 'variantImages_N' fields
  // (one per color-group index) are captured in a single multipart upload.
  const uploadAny = productUpload.any();
  uploadAny(req, res, function (err) {
    if (err instanceof multer.MulterError) {
      req.session.error_msg = 'Product images upload error: ' + err.message;
      const redirectPath = req.get('Referrer') || '/admin/products';
      return res.redirect(redirectPath);
    } else if (err) {
      req.session.error_msg = err.message;
      const redirectPath = req.get('Referrer') || '/admin/products';
      return res.redirect(redirectPath);
    }
    next();
  });
};
