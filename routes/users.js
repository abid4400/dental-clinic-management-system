const express = require('express');
const router = express.Router();
const { authorize } = require('../middleware/authorize');
const { PERMISSIONS } = require('../config/roles');
const userController = require('../controllers/userController');

router.use(authorize(...PERMISSIONS.manageUsers));

router.get('/', userController.list);
router.get('/new', userController.renderNew);
router.post('/', userController.create);
router.get('/:id/edit', userController.renderEdit);
router.put('/:id', userController.update);
router.post('/:id/toggle-active', userController.toggleActive);

module.exports = router;
