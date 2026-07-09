const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const isAuthenticated = require('../middleware/isAuthenticated');

router.get('/login', authController.getLogin);
router.post('/login', authController.postLogin);
router.get('/register', authController.getRegister);
router.post('/register', authController.postRegister);
router.get('/logout', authController.logout);

router.get('/forgot', authController.getForgot);
router.post('/forgot', authController.postForgot);
router.get('/reset/:token', authController.getReset);
router.post('/reset/:token', authController.postReset);

router.get('/verify/:token', authController.verifyEmail);
router.post('/resend-verification', isAuthenticated, authController.resendVerification);

// JWT for API clients (used with `Authorization: Bearer <token>` on /api/*)
router.post('/token', authController.postToken);

module.exports = router;
