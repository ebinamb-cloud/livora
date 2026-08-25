const AppError = require('../../utils/AppError');

const sendErrorDev = (err, req, res) => {
  console.error('ERROR 💥', err);

  // A) API / AJAX Response
  if (req.originalUrl.startsWith('/api') || req.xhr || req.headers.accept?.indexOf('json') > -1) {
    if (err.isOperational) {
      return res.status(err.statusCode).json({
        success: false,
        status: err.status,
        message: err.message
      });
    }
    return res.status(err.statusCode || 500).json({
      success: false,
      status: 'error',
      message: 'An unexpected error occurred. Please try again later.'
    });
  }

  // B) Rendered Website Response
  const isAdmin = req.originalUrl.startsWith('/admin');
  if (req.session) {
    req.session.error_msg = err.isOperational
      ? err.message
      : 'An unexpected error occurred. Please try again later.';
  }

  const redirectUrl = req.get('Referrer') || (isAdmin ? '/admin/dashboard' : '/');
  return res.redirect(redirectUrl);
};

const sendErrorProd = (err, req, res) => {
  console.error('ERROR 💥', err);

  // A) API / AJAX Response
  if (req.originalUrl.startsWith('/api') || req.xhr || req.headers.accept?.indexOf('json') > -1) {
    if (err.isOperational) {
      return res.status(err.statusCode).json({
        success: false,
        status: err.status,
        message: err.message
      });
    }
    return res.status(500).json({
      success: false,
      status: 'error',
      message: 'An unexpected error occurred. Please try again later.'
    });
  }

  // B) Rendered Website Response
  if (req.session) {
    req.session.error_msg = err.isOperational
      ? err.message
      : 'An unexpected error occurred. Please try again later.';
  }

  const isAdmin = req.originalUrl.startsWith('/admin');
  const redirectUrl = req.get('Referrer') || (isAdmin ? '/admin/dashboard' : '/');
  return res.redirect(redirectUrl);
};

module.exports = (err, req, res, next) => {
  err.statusCode = err.statusCode || 500;
  err.status = err.status || 'error';

  let error = { ...err };
  error.message = err.message;
  error.name = err.name;
  error.isOperational = err.isOperational;

  // Handle mongoose validation errors
  if (error.name === 'ValidationError') {
    const errors = Object.values(error.errors || {}).map(el => el.message);
    const message = `Please check your input: ${errors.join('. ')}`;
    error = new AppError(message, 400);
  }
  
  // Handle mongoose cast errors (invalid ObjectId)
  if (error.name === 'CastError') {
    const message = 'The requested resource could not be found.';
    error = new AppError(message, 400);
  }
  
  // Handle mongoose duplicate key
  if (error.code === 11000) {
    const value = error.errmsg ? error.errmsg.match(/(["'])(\\?.)*?\1/)?.[0] : 'record';
    const message = `An item with ${value || 'this value'} already exists. Please use a unique value.`;
    error = new AppError(message, 400);
  }

  if (process.env.NODE_ENV === 'development') {
    sendErrorDev(error, req, res);
  } else {
    sendErrorProd(error, req, res);
  }
};

