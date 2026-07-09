const PDFDocument = require('pdfkit');
const Prescription = require('../models/Prescription');
const Patient = require('../models/Patient');
const User = require('../models/User');
const Setting = require('../models/Setting');
const { ROLES } = require('../config/roles');
const { parsePage, buildPagination } = require('../utils/pagination');
const { logActivity } = require('../services/activityService');
const { fmtDate } = require('../utils/dates');

const isObjectId = (v) => /^[0-9a-f]{24}$/i.test(v || '');

/** Parse parallel medicine field arrays from the form into subdocuments. */
function parseMedicines(body) {
  const toArray = (v) => (Array.isArray(v) ? v : v !== undefined && v !== '' ? [v] : []);
  const names = toArray(body.medName);
  const dosages = toArray(body.medDosage);
  const freqs = toArray(body.medFrequency);
  const durations = toArray(body.medDuration);
  const instructions = toArray(body.medInstructions);

  return names
    .map((name, i) => ({
      name: (name || '').trim(),
      dosage: (dosages[i] || '').trim(),
      frequency: (freqs[i] || '').trim(),
      duration: (durations[i] || '').trim(),
      instructions: (instructions[i] || '').trim(),
    }))
    .filter((m) => m.name);
}

exports.list = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePage(req.query, 15);
    const filter = {};
    if ((req.user.role || ROLES.ADMIN) === ROLES.DENTIST) filter.dentist = req.user._id;
    if (isObjectId(req.query.patient)) filter.patient = req.query.patient;

    const [prescriptions, total] = await Promise.all([
      Prescription.find(filter)
        .sort({ date: -1 })
        .skip(skip)
        .limit(limit)
        .populate('patient', 'fullName patientId')
        .populate('dentist', 'name username'),
      Prescription.countDocuments(filter),
    ]);

    res.render('prescriptions/index', {
      title: 'Prescriptions',
      prescriptions,
      pagination: buildPagination(page, limit, total, req),
    });
  } catch (err) {
    next(err);
  }
};

exports.renderNew = async (req, res, next) => {
  try {
    const patients = await Patient.find({}).sort({ fullName: 1 }).select('fullName patientId');
    res.render('prescriptions/form', {
      title: 'New Prescription',
      patients,
      preselectedPatient: req.query.patient || '',
    });
  } catch (err) {
    next(err);
  }
};

exports.create = async (req, res, next) => {
  try {
    const medicines = parseMedicines(req.body);
    if (!medicines.length) {
      req.flash('error_msg', 'Add at least one medicine.');
      return res.redirect('/prescriptions/new');
    }

    const prescription = await Prescription.create({
      patient: req.body.patient,
      dentist: req.user._id,
      date: req.body.date ? new Date(req.body.date) : new Date(),
      diagnosis: (req.body.diagnosis || '').trim(),
      medicines,
      notes: (req.body.notes || '').trim(),
    });

    logActivity(req, 'prescription.created', {
      entityType: 'Prescription',
      entityId: prescription._id,
      description: `Issued prescription ${prescription.prescriptionNumber}`,
    });
    req.flash('success_msg', `Prescription ${prescription.prescriptionNumber} created.`);
    res.redirect(`/prescriptions/${prescription._id}`);
  } catch (err) {
    if (err.name === 'ValidationError') {
      req.flash('error_msg', err.message);
      return res.redirect('/prescriptions/new');
    }
    next(err);
  }
};

exports.show = async (req, res, next) => {
  try {
    const prescription = await Prescription.findById(req.params.id)
      .populate('patient', 'fullName patientId age dateOfBirth gender phone allergies')
      .populate('dentist', 'name username specialization');
    if (!prescription) {
      req.flash('error_msg', 'Prescription not found.');
      return res.redirect('/prescriptions');
    }
    res.render('prescriptions/show', { title: prescription.prescriptionNumber, prescription });
  } catch (err) {
    next(err);
  }
};

exports.remove = async (req, res, next) => {
  try {
    const prescription = await Prescription.findById(req.params.id);
    if (prescription) {
      await prescription.softDelete(req.user._id);
      logActivity(req, 'prescription.deleted', { entityType: 'Prescription', entityId: prescription._id });
      req.flash('success_msg', 'Prescription deleted.');
    }
    res.redirect('/prescriptions');
  } catch (err) {
    next(err);
  }
};

/** GET /prescriptions/:id/pdf — printable prescription with clinic branding. */
exports.pdf = async (req, res, next) => {
  try {
    const [prescription, clinic] = await Promise.all([
      Prescription.findById(req.params.id)
        .populate('patient', 'fullName patientId dateOfBirth gender phone allergies')
        .populate('dentist', 'name username specialization'),
      Setting.get(),
    ]);
    if (!prescription) {
      req.flash('error_msg', 'Prescription not found.');
      return res.redirect('/prescriptions');
    }

    const doc = new PDFDocument({ size: 'A5', margin: 36 });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${prescription.prescriptionNumber}.pdf"`);
    doc.pipe(res);

    const teal = '#0d9488';
    const slate = '#334155';
    const muted = '#64748b';
    const pageWidth = doc.page.width - 72;

    // Header with optional logo
    if (clinic.logo) {
      const match = /^data:image\/(png|jpe?g);base64,(.+)$/.exec(clinic.logo);
      if (match) {
        try {
          doc.image(Buffer.from(match[2], 'base64'), 36, 32, { width: 42, height: 42, fit: [42, 42] });
        } catch (e) {
          /* unsupported image — skip logo */
        }
      }
    }
    doc.fillColor(teal).fontSize(16).font('Helvetica-Bold').text(clinic.clinicName, 90, 36);
    doc.fillColor(muted).fontSize(8).font('Helvetica')
      .text([clinic.address, clinic.phone, clinic.email].filter(Boolean).join('  ·  ') || clinic.tagline, 90, 56);
    doc.moveTo(36, 84).lineTo(36 + pageWidth, 84).lineWidth(1.5).strokeColor(teal).stroke();

    // Meta
    doc.fillColor(slate).fontSize(9).font('Helvetica-Bold').text('PRESCRIPTION', 36, 96);
    doc.font('Helvetica').fillColor(muted)
      .text(`${prescription.prescriptionNumber}  ·  ${fmtDate(prescription.date)}`, 36, 96, { width: pageWidth, align: 'right' });

    // Patient block
    let y = 118;
    const p = prescription.patient;
    doc.fillColor(slate).fontSize(9).font('Helvetica-Bold').text('Patient:', 36, y);
    doc.font('Helvetica').text(
      `${p ? p.fullName : 'Unknown'}${p && p.patientId ? ` (${p.patientId})` : ''}` +
        `${p && p.dateOfBirth ? `  ·  DOB ${fmtDate(p.dateOfBirth)}` : ''}${p && p.gender ? `  ·  ${p.gender}` : ''}`,
      80, y
    );
    y += 14;
    if (p && p.allergies) {
      doc.fillColor('#e11d48').font('Helvetica-Bold').text(`Allergies: ${p.allergies}`, 36, y);
      y += 14;
    }
    if (prescription.diagnosis) {
      doc.fillColor(slate).font('Helvetica-Bold').text('Diagnosis:', 36, y);
      doc.font('Helvetica').text(prescription.diagnosis, 90, y, { width: pageWidth - 60 });
      y += 18;
    }

    // Rx symbol + medicines
    y += 6;
    doc.fillColor(teal).fontSize(22).font('Helvetica-Bold').text('℞', 36, y);
    y += 30;
    prescription.medicines.forEach((m, i) => {
      doc.fillColor(slate).fontSize(10).font('Helvetica-Bold').text(`${i + 1}. ${m.name}${m.dosage ? ` — ${m.dosage}` : ''}`, 48, y, { width: pageWidth - 20 });
      y = doc.y + 2;
      const details = [m.frequency, m.duration, m.instructions].filter(Boolean).join('  ·  ');
      if (details) {
        doc.fillColor(muted).fontSize(8.5).font('Helvetica').text(details, 60, y, { width: pageWidth - 40 });
        y = doc.y + 8;
      } else {
        y += 8;
      }
    });

    if (prescription.notes) {
      y += 6;
      doc.fillColor(slate).fontSize(9).font('Helvetica-Bold').text('Notes:', 36, y);
      doc.font('Helvetica').fillColor(muted).text(prescription.notes, 36, y + 12, { width: pageWidth });
    }

    // Signature
    const sigY = doc.page.height - 110;
    doc.moveTo(36 + pageWidth - 160, sigY).lineTo(36 + pageWidth, sigY).lineWidth(0.75).strokeColor(muted).stroke();
    doc.fillColor(slate).fontSize(9).font('Helvetica-Bold')
      .text(`Dr. ${prescription.dentist ? prescription.dentist.name || prescription.dentist.username : ''}`, 36 + pageWidth - 160, sigY + 6, { width: 160, align: 'center' });
    if (prescription.dentist && prescription.dentist.specialization) {
      doc.font('Helvetica').fillColor(muted).fontSize(8)
        .text(prescription.dentist.specialization, 36 + pageWidth - 160, sigY + 19, { width: 160, align: 'center' });
    }

    doc.fillColor('#94a3b8').fontSize(7).font('Helvetica')
      .text('This prescription was generated electronically and is valid with the prescriber\'s signature.', 36, doc.page.height - 60, { width: pageWidth, align: 'center' });

    doc.end();
    logActivity(req, 'prescription.printed', { entityType: 'Prescription', entityId: prescription._id });
  } catch (err) {
    next(err);
  }
};
