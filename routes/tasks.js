const express = require('express');
const router = express.Router();
const isAuthenticated = require('../middleware/isAuthenticated');
const { authorize } = require('../middleware/authorize');
const { PERMISSIONS } = require('../config/roles');
const upload = require('../middleware/upload');
const taskController = require('../controllers/taskController');

router.use(isAuthenticated);

router.get('/', taskController.renderTaskList);
router.get('/kanban', taskController.renderKanban);
router.get('/report/print', taskController.renderPrintReport);
router.get('/new', authorize(...PERMISSIONS.manageTasks), taskController.renderCreateForm);
router.post('/', authorize(...PERMISSIONS.manageTasks), upload.single('photo'), taskController.handleCreate);
router.get('/:id/edit', taskController.renderEditForm);
router.put('/:id', upload.single('photo'), taskController.handleUpdate);
router.post('/:id/status', taskController.handleStatus);
router.delete('/:id', authorize(...PERMISSIONS.manageTasks), taskController.handleDelete);

module.exports = router;
