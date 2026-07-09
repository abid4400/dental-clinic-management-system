const express = require('express');
const router = express.Router();
const isAuthenticated = require('../middleware/isAuthenticated');
const { authorize } = require('../middleware/authorize');
const { PERMISSIONS } = require('../config/roles');
const upload = require('../middleware/upload');
const settingsController = require('../controllers/settingsController');

router.use(isAuthenticated);

router.get('/', (req, res) => res.redirect('/settings/profile'));

router.get('/profile', settingsController.getProfile);
router.put('/profile', upload.single('avatar'), settingsController.updateProfile);

router.get('/security', settingsController.getSecurity);
router.post('/password', settingsController.changePassword);

router.get('/preferences', settingsController.getPreferences);
router.post('/preferences', settingsController.updatePreferences);
router.post('/theme', settingsController.updateTheme);

router.get('/clinic', authorize(...PERMISSIONS.manageSettings), settingsController.getClinic);
router.put('/clinic', authorize(...PERMISSIONS.manageSettings), upload.single('logo'), settingsController.updateClinic);

module.exports = router;
