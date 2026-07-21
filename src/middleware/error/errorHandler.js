const AppError = require('../../utils/AppError');

const sendErrorDev = (err, req, res) => {
  // A) API / AJAX Response
  if (req.originalUrl.startsWith('/api') || req.xhr || req.headers.accept?.indexOf('json') > -1) {
    return res.status(err.statusCode).json({
      success: false,
      status: err.status,
      error: err,
      message: err.message,
      stack: err.stack
    });
  }

  // B) Rendered Website Response
  // Check if it's admin or user route to render appropriate error page or send flash
  const isAdmin = req.originalUrl.startsWith('/admin');
  
  console.error('ERROR 💥', err);
  
  if (req.session) {
      req.session.error_msg = err.message;
  }
  
  // Back to previous page or dashboard
  const redirectUrl = req.get('Referrer') || (isAdmin ? '/admin/dashboard' : '/');
  return res.redirect(redirectUrl);
};

const sendErrorProd = (err, req, res) => {
  // A) API / AJAX Response
  if (req.originalUrl.startsWith('/api') || req.xhr || req.headers.accept?.indexOf('json') > -1) {
    // A) Operational, trusted error: send message to client
    if (err.isOperational) {
      return res.status(err.statusCode).json({
        success: false,
        status: err.status,
        message: err.message
      });
    }
    // B) Programming or other unknown error: don't leak error details
    console.error('ERROR 💥', err);
    return res.status(500).json({
      success: false,
      status: 'error',
      message: 'Something went very wrong!'
    });
  }

  // B) Rendered Website Response
  // A) Operational, trusted error: send message to client
  if (err.isOperational) {
    if (req.session) {
      req.session.error_msg = err.message;
    }
  } else {
    // B) Programming or other unknown error: don't leak error details
    console.error('ERROR 💥', err);
    if (req.session) {
      req.session.error_msg = 'Something went very wrong. Please try again later.';
    }
  }

  const isAdmin = req.originalUrl.startsWith('/admin');
  const redirectUrl = req.get('Referrer') || (isAdmin ? '/admin/dashboard' : '/');
  return res.redirect(redirectUrl);
};

module.exports = (err, req, res, next) => {
  err.statusCode = err.statusCode || 500;
  err.status = err.status || 'error';

  if (process.env.NODE_ENV === 'development') {
    sendErrorDev(err, req, res);
  } else {
    let error = { ...err };
    error.message = err.message;
    error.name = err.name;

    // Handle mongoose validation errors
    if (error.name === 'ValidationError') {
      const errors = Object.values(error.errors).map(el => el.message);
      const message = `Invalid input data. ${errors.join('. ')}`;
      error = new AppError(message, 400);
    }
    
    // Handle mongoose cast errors (invalid ObjectId)
    if (error.name === 'CastError') {
      const message = `Invalid ${error.path}: ${error.value}.`;
      error = new AppError(message, 400);
    }
    
    // Handle mongoose duplicate key
    if (error.code === 11000) {
      const value = error.errmsg ? error.errmsg.match(/(["'])(\\?.)*?\1/)[0] : 'value';
      const message = `Duplicate field value: ${value}. Please use another value!`;
      error = new AppError(message, 400);
    }

    // Handle JWT errors
    if (error.name === 'JsonWebTokenError') error = new AppError('Invalid token. Please log in again!', 401);
    if (error.name === 'TokenExpiredError') error = new AppError('Your token has expired! Please log in again.', 401);

    sendErrorProd(error, req, res);
  }
};
