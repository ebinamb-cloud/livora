import multer from 'multer';
import path from 'path';
import fs from 'fs';

const createStorage = (subfolder, prefix) => {
  return multer.memoryStorage();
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
  fileFilter: fileFilter,
});

const categoryUpload = multer({
  storage: createStorage('categories', 'category'),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: fileFilter,
});

const productUpload = multer({
  storage: createStorage('products', 'product'),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: fileFilter,
});

export const uploadProfileImage = (req, res, next) => {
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

export const uploadCategoryImage = (req, res, next) => {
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

export const uploadProductImages = (req, res, next) => {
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
