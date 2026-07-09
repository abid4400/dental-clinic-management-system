const express = require('express');
const router = express.Router();
const { authorize } = require('../middleware/authorize');
const { PERMISSIONS } = require('../config/roles');
const analyticsController = require('../controllers/analyticsController');

router.get('/', authorize(...PERMISSIONS.viewAnalytics), analyticsController.index);

module.exports = router;
