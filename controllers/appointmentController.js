const Appointment = require('../models/Appointment');
const Patient = require('../models/Patient');
const User = require('../models/User');
const Setting = require('../models/Setting');
const { ROLES } = require('../config/roles');
const { parsePage, buildPagination } = require('../utils/pagination');
const { logActivity } = require('../services/activityService');
const { notifyUser } = require('../services/notificationService');
const { sendMail } = require('../services/emailService');
const { fmtDateTime } = require('../utils/dates');

const STATUSES = ['scheduled', 'checked-in', 'completed', 'cancelled', 'missed'];
const PRIORITIES = ['low', 'medium', 'high', 'emergency'];

/** Appointments still "scheduled" 12h after their start time are marked missed. */
async function sweepMissed() {
  const cutoff = new Date(Date.now() - 12 * 60 * 60 * 1000);
  await Appointment.updateMany({ status: 'scheduled', start: { $lt: cutoff } }, { status: 'missed' });
}

async function loadFormOptions() {
  const [patients, dentists] = await Promise.all([
    Patient.find({}).sort({ fullName: 1 }).select('fullName patientId'),
    User.find({ role: ROLES.DENTIST, isActive: { $ne: false } }).sort({ name: 1 }).select('name username'),
  ]);
  return { patients, dentists };
}

function scopeForRole(req) {
  return (req.user.role || ROLES.ADMIN) === ROLES.DENTIST ? { dentist: req.user._id } : {};
}

// ---------- List ----------

exports.list = async (req, res, next) => {
  try {
    await sweepMissed();
    const { page, limit, skip } = parsePage(req.query, 15);
    const filter = { ...scopeForRole(req) };

    if (STATUSES.includes(req.query.status)) filter.status = req.query.status;
    if (PRIORITIES.includes(req.query.priority)) filter.priority = req.query.priority;
    if (req.query.dentist && /^[0-9a-f]{24}$/i.test(req.query.dentist)) filter.dentist = req.query.dentist;
    if (req.query.when === 'today') {
      const s = new Date(); s.setHours(0, 0, 0, 0);
      const e = new Date(); e.setHours(23, 59, 59, 999);
      filter.start = { $gte: s, $lte: e };
    } else if (req.query.when === 'upcoming') {
      filter.start = { $gte: new Date() };
    } else if (req.query.when === 'past') {
      filter.start = { $lt: new Date() };
    }

    const [appointments, total, { dentists }] = await Promise.all([
      Appointment.find(filter)
        .sort({ start: req.query.when === 'past' ? -1 : 1 })
        .skip(skip)
        .limit(limit)
        .populate('patient', 'fullName patientId')
        .populate('dentist', 'name username'),
      Appointment.countDocuments(filter),
      loadFormOptions(),
    ]);

    res.render('appointments/index', {
      title: 'Appointments',
      appointments,
      dentists,
      statuses: STATUSES,
      priorities: PRIORITIES,
      filters: {
        status: req.query.status || '',
        priority: req.query.priority || '',
        dentist: req.query.dentist || '',
        when: req.query.when || '',
      },
      pagination: buildPagination(page, limit, total, req),
    });
  } catch (err) {
    next(err);
  }
};

// ---------- Create / Edit ----------

exports.renderNew = async (req, res, next) => {
  try {
    const options = await loadFormOptions();
    res.render('appointments/form', {
      title: 'Schedule Appointment',
      appointment: null,
      preselectedPatient: req.query.patient || '',
      priorities: PRIORITIES,
      ...options,
    });
  } catch (err) {
    next(err);
  }
};

function appointmentPayload(body) {
  const start = body.start ? new Date(body.start) : null;
  let end = body.end ? new Date(body.end) : null;
  if (start && !end && body.durationMinutes) {
    end = new Date(start.getTime() + (Number(body.durationMinutes) || 30) * 60000);
  }
  return {
    patient: body.patient,
    dentist: body.dentist,
    treatment: (body.treatment || '').trim(),
    start,
    end,
    room: (body.room || '').trim(),
    priority: PRIORITIES.includes(body.priority) ? body.priority : 'medium',
    notes: (body.notes || '').trim(),
    cost: Math.max(0, Number(body.cost) || 0),
  };
}

async function notifyNewAppointment(req, appointment) {
  const [patient, dentist] = await Promise.all([
    Patient.findById(appointment.patient),
    User.findById(appointment.dentist),
  ]);
  if (dentist) {
    notifyUser(dentist._id, {
      type: 'appointment-new',
      title: 'New appointment scheduled',
      message: `${patient ? patient.fullName : 'A patient'} — ${appointment.treatment}, ${fmtDateTime(appointment.start)}`,
      link: `/appointments/${appointment._id}/edit`,
    });
  }
  if (patient && patient.email) {
    const clinic = await Setting.get().catch(() => null);
    sendMail({
      to: patient.email,
      subject: `Appointment confirmed — ${fmtDateTime(appointment.start)}`,
      title: 'Your appointment is confirmed',
      html: `<p>Dear ${patient.fullName},</p>
             <p>Your appointment for <strong>${appointment.treatment}</strong> is scheduled for
             <strong>${fmtDateTime(appointment.start)}</strong>${appointment.room ? ` in room ${appointment.room}` : ''}
             with Dr. ${dentist ? dentist.name || dentist.username : 'our team'}.</p>
             <p>Please arrive 10 minutes early. If you need to reschedule, call the clinic.</p>`,
      clinicName: clinic ? clinic.clinicName : undefined,
    });
  }
}

exports.create = async (req, res, next) => {
  try {
    const appointment = await Appointment.create({ ...appointmentPayload(req.body), createdBy: req.user._id });
    logActivity(req, 'appointment.created', {
      entityType: 'Appointment',
      entityId: appointment._id,
      description: `Scheduled ${appointment.treatment} for ${fmtDateTime(appointment.start)}`,
    });
    await notifyNewAppointment(req, appointment);
    req.flash('success_msg', 'Appointment scheduled.');
    res.redirect('/appointments');
  } catch (err) {
    if (err.name === 'ValidationError') {
      req.flash('error_msg', err.message);
      return res.redirect('/appointments/new');
    }
    next(err);
  }
};

exports.renderEdit = async (req, res, next) => {
  try {
    const appointment = await Appointment.findById(req.params.id)
      .populate('patient', 'fullName patientId')
      .populate('dentist', 'name username');
    if (!appointment) {
      req.flash('error_msg', 'Appointment not found.');
      return res.redirect('/appointments');
    }
    const options = await loadFormOptions();
    res.render('appointments/form', {
      title: 'Edit Appointment',
      appointment,
      preselectedPatient: '',
      priorities: PRIORITIES,
      ...options,
    });
  } catch (err) {
    next(err);
  }
};

exports.update = async (req, res, next) => {
  try {
    await Appointment.findByIdAndUpdate(req.params.id, appointmentPayload(req.body), { runValidators: true });
    logActivity(req, 'appointment.updated', { entityType: 'Appointment', entityId: req.params.id, description: 'Appointment updated' });
    req.flash('success_msg', 'Appointment updated.');
    res.redirect('/appointments');
  } catch (err) {
    if (err.name === 'ValidationError') {
      req.flash('error_msg', err.message);
      return res.redirect(`/appointments/${req.params.id}/edit`);
    }
    next(err);
  }
};

exports.remove = async (req, res, next) => {
  try {
    const appointment = await Appointment.findById(req.params.id);
    if (appointment) {
      await appointment.softDelete(req.user._id);
      logActivity(req, 'appointment.deleted', { entityType: 'Appointment', entityId: appointment._id });
      req.flash('success_msg', 'Appointment deleted.');
    }
    res.redirect('/appointments');
  } catch (err) {
    next(err);
  }
};

// ---------- Status transitions ----------

exports.setStatus = async (req, res, next) => {
  try {
    const status = req.body.status;
    if (!STATUSES.includes(status)) {
      req.flash('error_msg', 'Invalid status.');
      return res.redirect('/appointments');
    }
    const appointment = await Appointment.findById(req.params.id).populate('patient', 'fullName');
    if (!appointment) {
      req.flash('error_msg', 'Appointment not found.');
      return res.redirect('/appointments');
    }

    appointment.status = status;
    if (status === 'checked-in') appointment.checkedInAt = new Date();
    await appointment.save();

    logActivity(req, `appointment.${status}`, {
      entityType: 'Appointment',
      entityId: appointment._id,
      description: `${appointment.patient ? appointment.patient.fullName : 'Appointment'} — ${appointment.treatment}: ${status}`,
    });
    if (status === 'checked-in' && appointment.dentist) {
      notifyUser(appointment.dentist, {
        type: 'appointment-new',
        title: 'Patient checked in',
        message: `${appointment.patient ? appointment.patient.fullName : 'A patient'} is waiting (${appointment.treatment})`,
        link: `/appointments/${appointment._id}/edit`,
      });
    }
    req.flash('success_msg', `Appointment marked ${status}.`);
    res.redirect(req.get('Referer') || '/appointments');
  } catch (err) {
    next(err);
  }
};

/** Manual "send reminder" — email to the patient + in-app note to the dentist. */
exports.sendReminder = async (req, res, next) => {
  try {
    const appointment = await Appointment.findById(req.params.id)
      .populate('patient', 'fullName email')
      .populate('dentist', 'name username');
    if (!appointment) {
      req.flash('error_msg', 'Appointment not found.');
      return res.redirect('/appointments');
    }

    if (appointment.patient && appointment.patient.email) {
      await sendMail({
        to: appointment.patient.email,
        subject: `Reminder: appointment ${fmtDateTime(appointment.start)}`,
        title: 'Appointment reminder',
        html: `<p>Dear ${appointment.patient.fullName},</p>
               <p>This is a friendly reminder of your upcoming appointment for
               <strong>${appointment.treatment}</strong> on <strong>${fmtDateTime(appointment.start)}</strong>${appointment.room ? ` in room ${appointment.room}` : ''}.</p>`,
        clinicName: res.locals.clinic ? res.locals.clinic.clinicName : undefined,
      });
    }
    if (appointment.dentist) {
      notifyUser(appointment.dentist._id, {
        type: 'appointment-reminder',
        title: 'Appointment reminder',
        message: `${appointment.patient ? appointment.patient.fullName : 'Patient'} — ${appointment.treatment}, ${fmtDateTime(appointment.start)}`,
        link: `/appointments/${appointment._id}/edit`,
      });
    }
    appointment.reminderSent = true;
    await appointment.save();

    req.flash('success_msg', appointment.patient && appointment.patient.email
      ? 'Reminder sent to the patient.'
      : 'Reminder recorded (patient has no email on file).');
    res.redirect(req.get('Referer') || '/appointments');
  } catch (err) {
    next(err);
  }
};

// ---------- Calendar ----------

exports.calendar = async (req, res, next) => {
  try {
    const { dentists } = await loadFormOptions();
    const settings = await Setting.get().catch(() => null);
    res.render('appointments/calendar', {
      title: 'Calendar',
      dentists,
      holidays: settings ? settings.holidays : [],
      workingHours: settings ? settings.workingHours : [],
    });
  } catch (err) {
    next(err);
  }
};

const STATUS_COLORS = {
  scheduled: '#0d9488',
  'checked-in': '#7c3aed',
  completed: '#059669',
  cancelled: '#94a3b8',
  missed: '#e11d48',
};

/** JSON feed for FullCalendar. */
exports.calendarEvents = async (req, res, next) => {
  try {
    const filter = { ...scopeForRole(req) };
    if (req.query.start && req.query.end) {
      filter.start = { $gte: new Date(req.query.start), $lte: new Date(req.query.end) };
    }
    if (req.query.dentist && /^[0-9a-f]{24}$/i.test(req.query.dentist)) filter.dentist = req.query.dentist;

    const appointments = await Appointment.find(filter)
      .populate('patient', 'fullName')
      .populate('dentist', 'name username');

    res.json(
      appointments.map((a) => ({
        id: a._id,
        title: `${a.patient ? a.patient.fullName : 'Unknown'} · ${a.treatment}`,
        start: a.start,
        end: a.end || undefined,
        url: `/appointments/${a._id}/edit`,
        backgroundColor: STATUS_COLORS[a.status] || '#0d9488',
        borderColor: 'transparent',
        editable: ['scheduled', 'checked-in'].includes(a.status),
        extendedProps: { status: a.status, dentist: a.dentist ? a.dentist.name || a.dentist.username : '' },
      }))
    );
  } catch (err) {
    next(err);
  }
};

/** Drag-and-drop reschedule from the calendar (JSON PATCH). */
exports.reschedule = async (req, res, next) => {
  try {
    const appointment = await Appointment.findById(req.params.id);
    if (!appointment) return res.status(404).json({ success: false, message: 'Not found' });
    if (!['scheduled', 'checked-in'].includes(appointment.status)) {
      return res.status(400).json({ success: false, message: 'Only upcoming appointments can be rescheduled.' });
    }

    const start = new Date(req.body.start);
    if (isNaN(start)) return res.status(400).json({ success: false, message: 'Invalid date' });
    const end = req.body.end ? new Date(req.body.end) : null;

    appointment.start = start;
    appointment.end = end && !isNaN(end) ? end : undefined;
    appointment.reminderSent = false; // time changed — reminder is stale
    await appointment.save();

    logActivity(req, 'appointment.rescheduled', {
      entityType: 'Appointment',
      entityId: appointment._id,
      description: `Rescheduled to ${fmtDateTime(start)}`,
    });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};
