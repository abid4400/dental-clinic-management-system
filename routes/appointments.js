const express = require('express');
const router = express.Router();
const { authorize } = require('../middleware/authorize');
const { PERMISSIONS } = require('../config/roles');
const appointmentController = require('../controllers/appointmentController');

router.get('/', authorize(...PERMISSIONS.viewAppointments), appointmentController.list);
router.get('/calendar', authorize(...PERMISSIONS.viewAppointments), appointmentController.calendar);
router.get('/calendar/events', authorize(...PERMISSIONS.viewAppointments), appointmentController.calendarEvents);

router.get('/new', authorize(...PERMISSIONS.scheduleAppointments), appointmentController.renderNew);
router.post('/', authorize(...PERMISSIONS.scheduleAppointments), appointmentController.create);

router.get('/:id/edit', authorize(...PERMISSIONS.viewAppointments), appointmentController.renderEdit);
router.put('/:id', authorize(...PERMISSIONS.scheduleAppointments), appointmentController.update);
router.delete('/:id', authorize(...PERMISSIONS.scheduleAppointments), appointmentController.remove);

// Status transitions: check-in (receptionist), complete (dentist), cancel, etc.
router.post('/:id/status', authorize(...PERMISSIONS.viewAppointments), appointmentController.setStatus);
router.post('/:id/remind', authorize(...PERMISSIONS.scheduleAppointments), appointmentController.sendReminder);
router.patch('/:id/reschedule', authorize(...PERMISSIONS.scheduleAppointments), appointmentController.reschedule);

module.exports = router;
