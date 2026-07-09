const Task = require('../models/Task');
const Patient = require('../models/Patient');
const TreatmentRecord = require('../models/TreatmentRecord');
const Appointment = require('../models/Appointment');

/**
 * Smart-assist features (patient summaries, follow-up suggestions, overdue
 * patient detection) implemented as deterministic rules over clinic data.
 *
 * Deliberately NOT wired to an external LLM API: patient records are PHI and
 * should not leave the clinic's infrastructure, and the app stays fully
 * functional offline with zero third-party keys.
 */

/** Plain-language summary of a patient's clinical picture. */
async function patientSummary(patientId) {
  const [patient, records, upcoming, openTasks] = await Promise.all([
    Patient.findById(patientId),
    TreatmentRecord.find({ patient: patientId }).sort({ visitDate: -1 }).limit(10).populate('dentist', 'name username'),
    Appointment.find({ patient: patientId, start: { $gte: new Date() }, status: 'scheduled' }).sort({ start: 1 }).limit(3),
    Task.find({ patient: patientId, status: { $in: ['pending', 'in-progress'] } }),
  ]);
  if (!patient) return null;

  const parts = [];
  parts.push(
    `${patient.fullName} (${patient.patientId})` +
      (patient.age != null ? `, ${patient.age} years old` : '') +
      (patient.gender ? `, ${patient.gender}` : '') +
      `, registered ${patient.createdAt.toLocaleDateString()}.`
  );
  if (patient.allergies) parts.push(`⚠ Allergies on file: ${patient.allergies}.`);
  if (patient.medicalHistory) parts.push(`Medical history: ${patient.medicalHistory}.`);

  if (records.length) {
    const last = records[0];
    parts.push(
      `${records.length} recorded visit${records.length > 1 ? 's' : ''}; most recent on ` +
        `${last.visitDate.toLocaleDateString()} — ${last.treatment}` +
        (last.diagnosis ? ` (diagnosis: ${last.diagnosis})` : '') + '.'
    );
    const treatments = [...new Set(records.map((r) => r.treatment))].slice(0, 5);
    if (treatments.length > 1) parts.push(`Treatments to date: ${treatments.join(', ')}.`);
  } else {
    parts.push('No treatment visits recorded yet.');
  }

  if (upcoming.length) {
    parts.push(`Next appointment: ${upcoming[0].treatment} on ${upcoming[0].start.toLocaleString()}.`);
  } else {
    parts.push('No upcoming appointments scheduled.');
  }
  if (openTasks.length) parts.push(`${openTasks.length} open task${openTasks.length > 1 ? 's' : ''} linked to this patient.`);

  return parts.join(' ');
}

/**
 * Patients likely due for a follow-up: last visit older than `days` days,
 * with no future appointment on the books.
 */
async function overduePatients(days = 180, limit = 20) {
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const lastVisits = await TreatmentRecord.aggregate([
    { $match: { isDeleted: { $ne: true } } },
    { $group: { _id: '$patient', lastVisit: { $max: '$visitDate' } } },
    { $match: { lastVisit: { $lt: cutoff } } },
    { $sort: { lastVisit: 1 } },
    { $limit: limit * 2 },
  ]);

  const withFuture = await Appointment.find({
    patient: { $in: lastVisits.map((v) => v._id) },
    start: { $gte: new Date() },
    status: { $in: ['scheduled', 'checked-in'] },
  }).distinct('patient');
  const futureSet = new Set(withFuture.map(String));

  const due = lastVisits.filter((v) => !futureSet.has(String(v._id))).slice(0, limit);
  const patients = await Patient.find({ _id: { $in: due.map((v) => v._id) } });
  const byId = new Map(patients.map((p) => [String(p._id), p]));

  return due
    .map((v) => ({ patient: byId.get(String(v._id)), lastVisit: v.lastVisit }))
    .filter((x) => x.patient);
}

/** Rule-based follow-up task suggestions from recent treatment records. */
async function suggestedFollowUps(limit = 10) {
  const FOLLOW_UP_RULES = [
    { match: /extraction|surgery|implant/i, afterDays: 7, title: 'Post-operative check' },
    { match: /root canal/i, afterDays: 14, title: 'Root canal follow-up' },
    { match: /cleaning|scaling/i, afterDays: 180, title: 'Routine cleaning recall' },
    { match: /orthodontic|braces|aligner/i, afterDays: 30, title: 'Orthodontic adjustment' },
  ];

  const since = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);
  const records = await TreatmentRecord.find({ visitDate: { $gte: since } })
    .sort({ visitDate: -1 })
    .limit(200)
    .populate('patient', 'fullName patientId')
    .populate('dentist', 'name username');

  const suggestions = [];
  const seenPatients = new Set();

  for (const record of records) {
    if (!record.patient || seenPatients.has(String(record.patient._id))) continue;
    const rule = FOLLOW_UP_RULES.find((r) => r.match.test(record.treatment));
    if (!rule) continue;

    const dueDate = new Date(record.visitDate.getTime() + rule.afterDays * 24 * 60 * 60 * 1000);
    if (dueDate.getTime() > Date.now() + 30 * 24 * 60 * 60 * 1000) continue; // not due soon

    const alreadyTracked = await Task.exists({
      patient: record.patient._id,
      status: { $in: ['pending', 'in-progress'] },
      category: 'follow-up',
    });
    if (alreadyTracked) continue;

    seenPatients.add(String(record.patient._id));
    suggestions.push({
      title: `${rule.title} — ${record.patient.fullName}`,
      patient: record.patient,
      dentist: record.dentist,
      basedOn: record.treatment,
      visitDate: record.visitDate,
      dueDate,
    });
    if (suggestions.length >= limit) break;
  }

  return suggestions;
}

/** One-paragraph summary of a treatment record (for reports/prints). */
function treatmentSummary(record) {
  const bits = [
    `Visit on ${record.visitDate.toLocaleDateString()}`,
    record.diagnosis ? `diagnosed with ${record.diagnosis}` : null,
    `treated with ${record.treatment}`,
    record.medication ? `medication: ${record.medication}` : null,
    record.durationMinutes ? `duration ${record.durationMinutes} min` : null,
    record.cost ? `billed ${record.cost.toFixed(2)}` : null,
  ].filter(Boolean);
  return bits.join('; ') + '.';
}

module.exports = { patientSummary, overduePatients, suggestedFollowUps, treatmentSummary };
