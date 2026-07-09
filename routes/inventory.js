const express = require('express');
const router = express.Router();
const { authorize } = require('../middleware/authorize');
const { PERMISSIONS } = require('../config/roles');
const inventoryController = require('../controllers/inventoryController');

router.get('/', authorize(...PERMISSIONS.viewInventory), inventoryController.list);
router.get('/new', authorize(...PERMISSIONS.manageInventory), inventoryController.renderNew);
router.post('/', authorize(...PERMISSIONS.manageInventory), inventoryController.create);
router.get('/:id/edit', authorize(...PERMISSIONS.manageInventory), inventoryController.renderEdit);
router.put('/:id', authorize(...PERMISSIONS.manageInventory), inventoryController.update);
router.post('/:id/adjust', authorize(...PERMISSIONS.manageInventory), inventoryController.adjust);
router.delete('/:id', authorize(...PERMISSIONS.manageInventory), inventoryController.remove);

module.exports = router;
