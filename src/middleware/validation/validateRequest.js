const { validationResult } = require('express-validator');

/**
 * Reusable validation middleware.
 * - For AJAX/JSON requests: responds with 400 JSON error.
 * - For form submissions: saves error to session, preserves oldInput, redirects back.
 *
 * @param {string|function} [redirectPath] - Optional path or resolver function to redirect to on error.
 * @returns Express middleware function
 */
const validateRequest = (redirectPath) => (req, res, next) => {
  const errors = validationResult(req);

  if (errors.isEmpty()) {
    if (req.session) {
      delete req.session.validationErrors;
      delete req.session.oldInput;
    }
    return next();
  }

  const message = errors.array()[0].msg;

  const isAjax =
    req.xhr ||
    req.headers['x-requested-with'] === 'XMLHttpRequest' ||
    (req.headers.accept && req.headers.accept.includes('application/json'));

  if (isAjax) {
    return res.status(400).json({ success: false, message });
  }

  if (req.session) {
    const allErrors = errors.array();
    req.session.validationErrors = allErrors;
    req.session.oldInput = req.body;

    if (req.body.modalType) {
      req.session.activeModal = req.body.modalType;
      delete req.session.error_msg;
    } else {
      req.session.error_msg = message || 'Please check the highlighted errors and try again.';
    }

    if (req.params.itemId || req.body.itemId) {
      req.session.activeItemId = req.params.itemId || req.body.itemId;
    }

    return req.session.save(() => {
      let targetUrl = typeof redirectPath === 'function' ? redirectPath(req) : redirectPath;
      if (!targetUrl) {
        targetUrl = req.get('Referrer') || req.header('Referrer') || req.originalUrl;
      }
      return res.redirect(targetUrl);
    });
  }

  let targetUrl = typeof redirectPath === 'function' ? redirectPath(req) : redirectPath;
  if (!targetUrl) {
    targetUrl = req.get('Referrer') || req.header('Referrer') || req.originalUrl;
  }
  return res.redirect(targetUrl);
};

module.exports = validateRequest;
