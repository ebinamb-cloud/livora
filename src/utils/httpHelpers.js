/**
 * Helper utility to determine if a request is AJAX
 */
exports.isAjaxRequest = (req) => {
  return req.xhr || (req.headers.accept && req.headers.accept.indexOf('json') > -1);
};

/**
 * Standardized success JSON response
 */
exports.sendJsonSuccess = (res, message, data = {}, statusCode = 200) => {
  return res.status(statusCode).json({
    success: true,
    message,
    ...data
  });
};

/**
 * Standardized error JSON response
 */
exports.sendJsonError = (res, message, statusCode = 400) => {
  return res.status(statusCode).json({
    success: false,
    message
  });
};
