const express = require('express');
const router = express.Router();
const { authorize } = require('../middleware/authorize');
const { PERMISSIONS } = require('../config/roles');
const upload = require('../middleware/upload');
const { uploadDocument } = require('../middleware/upload');
const patientController = require('../controllers/patientController');

router.get('/', authorize(...PERMISSIONS.viewPatients), patientController.list);
router.get('/new', authorize(...PERMISSIONS.registerPatients), patientController.renderNew);
router.post('/', authorize(...PERMISSIONS.registerPatients), upload.single('photo'), patientController.create);

router.get('/:id', authorize(...PERMISSIONS.viewPatients), patientController.profile);
router.get('/:id/edit', authorize(...PERMISSIONS.editPatients), patientController.renderEdit);
router.put('/:id', authorize(...PERMISSIONS.editPatients), upload.single('photo'), patientController.update);
router.delete('/:id', authorize(...PERMISSIONS.deletePatients), patientController.remove);

// Documents & X-rays
router.post('/:id/documents', authorize(...PERMISSIONS.editPatients), uploadDocument.single('file'), patientController.uploadDocument);
router.get('/:id/documents/:docId', authorize(...PERMISSIONS.viewPatients), patientController.viewDocument);
router.delete('/:id/documents/:docId', authorize(...PERMISSIONS.editPatients), patientController.removeDocument);

// Treatment history (clinical visits) — attachments are photos/X-rays,
// rendered inline as images, so only image uploads are accepted here.
router.post('/:id/records', authorize(...PERMISSIONS.updateTreatmentNotes), upload.single('attachment'), patientController.addRecord);

module.exports = router;
