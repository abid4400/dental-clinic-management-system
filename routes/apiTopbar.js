const express = require('express');
const router = express.Router();
const isAuthenticatedApi = require('../middleware/isAuthenticatedApi');
const notificationController = require('../controllers/notificationController');
const searchController = require('../controllers/searchController');

router.use(isAuthenticatedApi);

router.get('/notifications', notificationController.apiList);
router.get('/search', searchController.globalSearch);

module.exports = router;
