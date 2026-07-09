const express = require('express');
const router = express.Router();
const { authorize } = require('../middleware/authorize');
const { PERMISSIONS } = require('../config/roles');
const activityController = require('../controllers/activityController');

router.get('/', authorize(...PERMISSIONS.viewActivityLogs), activityController.list);

module.exports = router;
