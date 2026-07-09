const express = require('express');
const router = express.Router();
const isAuthenticated = require('../middleware/isAuthenticated');
const dashboardController = require('../controllers/dashboardController');

router.get('/', isAuthenticated, dashboardController.index);

module.exports = router;
