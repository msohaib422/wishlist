const router = require('express').Router();
const ctrl = require('../controllers/auth.controller');
const { protect } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { authLimiter } = require('../middleware/rateLimit');
const config = require('../config/env');
const limiter = config.isTest ? (_req, _res, next) => next() : authLimiter;
const {
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  changePasswordSchema,
  updateProfileSchema,
} = require('../utils/validators');

router.post('/register', limiter,validate(registerSchema), ctrl.register);
router.post('/login', limiter,validate(loginSchema), ctrl.login);
router.post('/logout', ctrl.logout);
router.post('/refresh', protect, ctrl.refresh);
router.post('/forgot-password', limiter,validate(forgotPasswordSchema), ctrl.forgotPassword);
router.post('/reset-password', limiter,validate(resetPasswordSchema), ctrl.resetPassword);

router.use(protect);
router.get('/me', ctrl.me);
router.patch('/profile', validate(updateProfileSchema), ctrl.updateProfile);
router.post('/change-password', validate(changePasswordSchema), ctrl.changePassword);

module.exports = router;
