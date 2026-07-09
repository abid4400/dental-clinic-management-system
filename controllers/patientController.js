const Patient = require('../models/Patient');
const Appointment = require('../models/Appointment');
const Task = require('../models/Task');
const Prescription = require('../models/Prescription');
const TreatmentRecord = require('../models/TreatmentRecord');
const User = require('../models/User');
const { ROLES } = require('../config/roles');
const { fileToDataUri } = require('../utils/datauri');
const { parsePage, buildPagination } = require('../utils/pagination');
const { logActivity } = require('../services/activityService');
const insights = require('../services/insightsService');

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const GENDERS = ['male', 'female', 'other'];
const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

function patientPayload(body) {
  return {
    fullName: (body.fullName || '').trim(),
    gender: GENDERS.includes(body.gender) ? body.gender : '',
    dateOfBirth: body.dateOfBirth ? new Date(body.dateOfBirth) : undefined,
    phone: (body.phone || '').trim(),
    email: (body.email || '').trim().toLowerCase(),
    address: (body.address || '').trim(),
    bloodGroup: BLOOD_GROUPS.includes(body.bloodGroup) ? body.bloodGroup : '',
    medicalHistory: (body.medicalHistory || '').trim(),
    allergies: (body.allergies || '').trim(),
    insurance: {
      provider: (body.insuranceProvider || '').trim(),
      policyNumber: (body.insurancePolicyNumber || '').trim(),
      notes: (body.insuranceNotes || '').trim(),
    },
    emergencyContact: {
      name: (body.emergencyName || '').trim(),
      phone: (body.emergencyPhone || '').trim(),
      relation: (body.emergencyRelation || '').trim(),
    },
    notes: (body.notes || '').trim(),
  };
}

// ---------- List ----------

exports.list = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePage(req.query, 12);
    const filter = {};

    const q = (req.query.q || '').trim();
    if (q) {
      const rx = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ fullName: rx }, { phone: rx }, { email: rx }, { patientId: rx }];
    }
    if (GENDERS.includes(req.query.gender)) filter.gender = req.query.gender;
    if (BLOOD_GROUPS.includes(req.query.bloodGroup)) filter.bloodGroup = req.query.bloodGroup;

    const sort = req.query.sort === 'name' ? { fullName: 1 } : { createdAt: -1 };

    const [patients, total] = await Promise.all([
      Patient.find(filter).sort(sort).skip(skip).limit(limit),
      Patient.countDocuments(filter),
    ]);

    res.render('patients/index', {
      title: 'Patients',
      patients,
      bloodGroups: BLOOD_GROUPS,
      filters: { q, gender: req.query.gender || '', bloodGroup: req.query.bloodGroup || '', sort: req.query.sort || '' },
      pagination: buildPagination(page, limit, total, req),
    });
  } catch (err) {
    next(err);
  }
};

// ---------- Create / Edit ----------

exports.renderNew = (req, res) => {
  res.render('patients/form', { title: 'Register Patient', patient: null, bloodGroups: BLOOD_GROUPS });
};

exports.create = async (req, res, next) => {
  try {
    const payload = patientPayload(req.body);
    const photo = fileToDataUri(req.file);
    if (photo) payload.photo = photo;
    payload.registeredBy = req.user._id;

    const patient = await Patient.create(payload);
    logActivity(req, 'patient.created', {
      entityType: 'Patient',
      entityId: patient._id,
      description: `Registered patient ${patient.fullName} (${patient.patientId})`,
    });
    req.flash('success_msg', `Patient ${patient.fullName} registered as ${patient.patientId}.`);
    res.redirect(`/patients/${patient._id}`);
  } catch (err) {
    if (err.name === 'ValidationError') {
      req.flash('error_msg', err.message);
      return res.redirect('/patients/new');
    }
    next(err);
  }
};

exports.renderEdit = async (req, res, next) => {
  try {
    const patient = await Patient.findById(req.params.id);
    if (!patient) {
      req.flash('error_msg', 'Patient not found.');
      return res.redirect('/patients');
    }
    res.render('patients/form', { title: `Edit ${patient.fullName}`, patient, bloodGroups: BLOOD_GROUPS });
  } catch (err) {
    next(err);
  }
};

exports.update = async (req, res, next) => {
  try {
    const patient = await Patient.findById(req.params.id);
    if (!patient) {
      req.flash('error_msg', 'Patient not found.');
      return res.redirect('/patients');
    }
    Object.assign(patient, patientPayload(req.body));
    const photo = fileToDataUri(req.file);
    if (photo) patient.photo = photo;
    if (req.body.removePhoto === 'true' && !photo) patient.photo = '';

    await patient.save();
    logActivity(req, 'patient.updated', {
      entityType: 'Patient',
      entityId: patient._id,
      description: `Updated patient ${patient.fullName}`,
    });
    req.flash('success_msg', 'Patient updated.');
    res.redirect(`/patients/${patient._id}`);
  } catch (err) {
    if (err.name === 'ValidationError') {
      req.flash('error_msg', err.message);
      return res.redirect(`/patients/${req.params.id}/edit`);
    }
    next(err);
  }
};

exports.remove = async (req, res, next) => {
  try {
    const patient = await Patient.findById(req.params.id);
    if (patient) {
      await patient.softDelete(req.user._id);
      logActivity(req, 'patient.deleted', {
        entityType: 'Patient',
        entityId: patient._id,
        description: `Deleted patient ${patient.fullName} (${patient.patientId})`,
      });
      req.flash('success_msg', 'Patient deleted.');
    }
    res.redirect('/patients');
  } catch (err) {
    next(err);
  }
};

// ---------- Profile ----------

exports.profile = async (req, res, next) => {
  try {
    const patient = await Patient.findById(req.params.id).populate('registeredBy', 'name username');
    if (!patient) {
      req.flash('error_msg', 'Patient not found.');
      return res.redirect('/patients');
    }

    const [records, appointments, prescriptions, tasks, summary] = await Promise.all([
      TreatmentRecord.find({ patient: patient._id }).sort({ visitDate: -1 }).populate('dentist', 'name username'),
      Appointment.find({ patient: patient._id }).sort({ start: -1 }).limit(20).populate('dentist', 'name username'),
      Prescription.find({ patient: patient._id }).sort({ date: -1 }).populate('dentist', 'name username'),
      Task.find({ patient: patient._id }).sort({ createdAt: -1 }).limit(20),
      insights.patientSummary(patient._id).catch(() => null),
    ]);

    const dentists = (req.user.role || ROLES.ADMIN) === ROLES.ADMIN || req.user.role === ROLES.DENTIST
      ? await User.find({ role: ROLES.DENTIST, isActive: { $ne: false } }).sort({ name: 1 })
      : [];

    res.render('patients/profile', {
      title: patient.fullName,
      patient,
      records,
      appointments,
      prescriptions,
      tasks,
      summary,
      dentists,
      tab: ['overview', 'visits', 'documents', 'appointments', 'prescriptions'].includes(req.query.tab)
        ? req.query.tab
        : 'overview',
    });
  } catch (err) {
    next(err);
  }
};

// ---------- Documents ----------

exports.uploadDocument = async (req, res, next) => {
  try {
    const patient = await Patient.findById(req.params.id);
    if (!patient) {
      req.flash('error_msg', 'Patient not found.');
      return res.redirect('/patients');
    }
    if (!req.file) {
      req.flash('error_msg', 'Please choose a file to upload.');
      return res.redirect(`/patients/${patient._id}?tab=documents`);
    }

    const kinds = ['document', 'xray', 'prescription', 'lab-report', 'medical-record', 'invoice'];
    patient.documents.push({
      kind: kinds.includes(req.body.kind) ? req.body.kind : 'document',
      label: (req.body.label || req.file.originalname || 'Document').trim(),
      mimeType: req.file.mimetype,
      data: fileToDataUri(req.file),
      uploadedBy: req.user._id,
    });
    await patient.save();

    logActivity(req, 'patient.document-uploaded', {
      entityType: 'Patient',
      entityId: patient._id,
      description: `Uploaded ${req.body.kind || 'document'} for ${patient.fullName}`,
    });
    req.flash('success_msg', 'Document uploaded.');
    res.redirect(`/patients/${patient._id}?tab=documents`);
  } catch (err) {
    next(err);
  }
};

exports.removeDocument = async (req, res, next) => {
  try {
    const patient = await Patient.findById(req.params.id);
    if (patient) {
      patient.documents.pull({ _id: req.params.docId });
      await patient.save();
      req.flash('success_msg', 'Document removed.');
    }
    res.redirect(`/patients/${req.params.id}?tab=documents`);
  } catch (err) {
    next(err);
  }
};

/** Stream a stored document (data URI → binary) so PDFs open in the browser. */
exports.viewDocument = async (req, res, next) => {
  try {
    const patient = await Patient.findById(req.params.id);
    const doc = patient && patient.documents.id(req.params.docId);
    if (!doc) return res.status(404).render('404', { title: 'Not Found' });

    const match = /^data:([^;]+);base64,(.+)$/.exec(doc.data);
    if (!match) return res.status(404).render('404', { title: 'Not Found' });

    res.setHeader('Content-Type', match[1]);
    res.setHeader('Content-Disposition', `inline; filename="${doc.label.replace(/[^\w.\- ]/g, '') || 'document'}"`);
    res.send(Buffer.from(match[2], 'base64'));
  } catch (err) {
    next(err);
  }
};

// ---------- Treatment records (visit history) ----------

exports.addRecord = async (req, res, next) => {
  try {
    const patient = await Patient.findById(req.params.id);
    if (!patient) {
      req.flash('error_msg', 'Patient not found.');
      return res.redirect('/patients');
    }

    const record = await TreatmentRecord.create({
      patient: patient._id,
      dentist: req.body.dentist || req.user._id,
      visitDate: req.body.visitDate ? new Date(req.body.visitDate) : new Date(),
      diagnosis: (req.body.diagnosis || '').trim(),
      treatment: (req.body.treatment || '').trim(),
      medication: (req.body.medication || '').trim(),
      notes: (req.body.notes || '').trim(),
      cost: Math.max(0, Number(req.body.cost) || 0),
      durationMinutes: Math.max(0, Number(req.body.durationMinutes) || 0) || undefined,
      attachments: req.file
        ? [{
            kind: req.body.attachmentKind === 'xray' ? 'xray' : 'image',
            label: (req.body.attachmentLabel || req.file.originalname || '').trim(),
            mimeType: req.file.mimetype,
            data: fileToDataUri(req.file),
          }]
        : [],
      createdBy: req.user._id,
    });

    logActivity(req, 'treatment.recorded', {
      entityType: 'TreatmentRecord',
      entityId: record._id,
      description: `Recorded "${record.treatment}" for ${patient.fullName}`,
    });
    req.flash('success_msg', `Visit recorded (invoice ${record.invoiceNumber}).`);
    res.redirect(`/patients/${patient._id}?tab=visits`);
  } catch (err) {
    if (err.name === 'ValidationError') {
      req.flash('error_msg', err.message);
      return res.redirect(`/patients/${req.params.id}?tab=visits`);
    }
    next(err);
  }
};
