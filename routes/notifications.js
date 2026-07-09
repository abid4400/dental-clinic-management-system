const express = require('express');
const router = express.Router();
const isAuthenticated = require('../middleware/isAuthenticated');
const notificationController = require('../controllers/notificationController');

router.use(isAuthenticated);

router.get('/', notificationController.list);
router.post('/read-all', notificationController.markAllRead);
router.post('/:id/read', notificationController.markRead);
router.delete('/:id', notificationController.remove);

module.exports = router;
