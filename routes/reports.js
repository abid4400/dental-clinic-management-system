const express = require('express');
const router = express.Router();
const { authorize } = require('../middleware/authorize');
const { PERMISSIONS } = require('../config/roles');
const reportController = require('../controllers/reportController');

router.use(authorize(...PERMISSIONS.generateReports));

router.get('/', reportController.index);
router.get('/generate', reportController.generate);

module.exports = router;
