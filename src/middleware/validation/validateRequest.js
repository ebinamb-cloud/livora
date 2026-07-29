const { validationResult } = require('express-validator');

/**
 * Reusable validation middleware.
 * - For AJAX/JSON requests: responds with 400 JSON error.
 * - For form submissions: saves error to session, preserves oldInput, redirects back.
 *
 * @param {string} [redirectPath] - Optional path to redirect to on error (overrides referrer).
 * @returns Express middleware function
 */
const validateRequest = (redirectPath) => (req, res, next) => {
  // const errors = validationResult(req);
  // if (errors.isEmpty()) return next();


const errors = validationResult(req);

if (errors.isEmpty()) {
  if (req.session) {
    delete req.session.validationErrors;
    delete req.session.oldInput;
  }

  return next();
}

  const message = errors.array()[0].msg;

  // AJAX / fetch request
  const isAjax =
    req.xhr ||
    req.headers['x-requested-with'] === 'XMLHttpRequest' ||
    (req.headers.accept && req.headers.accept.includes('application/json'));

  if (isAjax) {
    return res.status(400).json({ success: false, message });
  }

  // Regular form submission
  if (req.session) {
    // req.session.error_msg = message;
    // req.session.validationErrors = errors.array();


const allErrors = errors.array();

req.session.validationErrors = allErrors;
req.session.error_msg = 'Please check the highlighted errors and try again.';

    req.session.oldInput = req.body;
  }

  const fallback = redirectPath || req.get('Referrer') || '/';
  return res.redirect(fallback);
};

module.exports = validateRequest;
