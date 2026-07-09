const express = require('express');
const router = express.Router();
const { authorize } = require('../middleware/authorize');
const { PERMISSIONS } = require('../config/roles');
const prescriptionController = require('../controllers/prescriptionController');

router.get('/', authorize(...PERMISSIONS.viewPrescriptions), prescriptionController.list);
router.get('/new', authorize(...PERMISSIONS.createPrescriptions), prescriptionController.renderNew);
router.post('/', authorize(...PERMISSIONS.createPrescriptions), prescriptionController.create);
router.get('/:id', authorize(...PERMISSIONS.viewPrescriptions), prescriptionController.show);
router.get('/:id/pdf', authorize(...PERMISSIONS.viewPrescriptions), prescriptionController.pdf);
router.delete('/:id', authorize(...PERMISSIONS.createPrescriptions), prescriptionController.remove);

module.exports = router;
