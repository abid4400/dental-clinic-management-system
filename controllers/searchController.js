const Patient = require('../models/Patient');
const Task = require('../models/Task');
const Appointment = require('../models/Appointment');
const User = require('../models/User');
const InventoryItem = require('../models/InventoryItem');
const Prescription = require('../models/Prescription');
const { fmtDateTime } = require('../utils/dates');
const { ROLES, PERMISSIONS } = require('../config/roles');

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function allowed(user, permission) {
  const role = user.role || ROLES.ADMIN;
  return role === ROLES.ADMIN || (PERMISSIONS[permission] || []).includes(role);
}

/**
 * GET /api/search?q= — global instant search across entities the current
 * user is allowed to see. Returns grouped results for the topbar dropdown.
 */
exports.globalSearch = async (req, res, next) => {
  try {
    const q = (req.query.q || '').trim().slice(0, 80);
    if (q.length < 2) return res.json({ success: true, data: [] });
    const rx = new RegExp(escapeRegex(q), 'i');
    const groups = [];

    const jobs = [];

    if (allowed(req.user, 'viewPatients')) {
      jobs.push(
        Patient.find({ $or: [{ fullName: rx }, { phone: rx }, { email: rx }, { patientId: rx }] })
          .limit(5)
          .then((items) =>
            items.length &&
            groups.push({
              label: 'Patients',
              items: items.map((p) => ({
                title: p.fullName,
                subtitle: `${p.patientId} · ${p.phone}`,
                href: `/patients/${p._id}`,
              })),
            })
          )
      );
    }

    if (allowed(req.user, 'viewTasks')) {
      jobs.push(
        Task.find({ $or: [{ title: rx }, { patientName: rx }, { doctorName: rx }] })
          .limit(5)
          .then((items) =>
            items.length &&
            groups.push({
              label: 'Tasks',
              items: items.map((t) => ({
                title: t.title,
                subtitle: `${t.status}${t.patientName ? ' · ' + t.patientName : ''}`,
                href: `/tasks/${t._id}/edit`,
              })),
            })
          )
      );
    }

    if (allowed(req.user, 'viewAppointments')) {
      jobs.push(
        Appointment.find({ treatment: rx })
          .limit(5)
          .populate('patient', 'fullName')
          .then((items) =>
            items.length &&
            groups.push({
              label: 'Appointments',
              items: items.map((a) => ({
                title: `${a.treatment} — ${a.patient ? a.patient.fullName : 'Unknown'}`,
                subtitle: fmtDateTime(a.start),
                href: `/appointments/${a._id}/edit`,
              })),
            })
          )
      );
    }

    jobs.push(
      User.find({
        $or: [{ name: rx }, { username: rx }, { specialization: rx }],
        isActive: { $ne: false },
      })
        .limit(5)
        .then((items) =>
          items.length &&
          groups.push({
            label: 'Staff',
            items: items.map((u) => ({
              title: u.name || u.username,
              subtitle: u.role || 'admin',
              href: allowed(req.user, 'manageUsers') ? `/users/${u._id}/edit` : '#',
            })),
          })
        )
    );

    if (allowed(req.user, 'viewInventory')) {
      jobs.push(
        InventoryItem.find({ $or: [{ name: rx }, { sku: rx }] })
          .limit(5)
          .then((items) =>
            items.length &&
            groups.push({
              label: 'Inventory',
              items: items.map((i) => ({
                title: i.name,
                subtitle: `${i.quantity} ${i.unit} in stock`,
                href: `/inventory/${i._id}/edit`,
              })),
            })
          )
      );
    }

    if (allowed(req.user, 'viewPrescriptions')) {
      jobs.push(
        Prescription.find({ $or: [{ prescriptionNumber: rx }, { diagnosis: rx }] })
          .limit(5)
          .populate('patient', 'fullName')
          .then((items) =>
            items.length &&
            groups.push({
              label: 'Prescriptions',
              items: items.map((p) => ({
                title: `${p.prescriptionNumber} — ${p.patient ? p.patient.fullName : 'Unknown'}`,
                subtitle: fmtDateTime(p.date),
                href: `/prescriptions/${p._id}`,
              })),
            })
          )
      );
    }

    await Promise.all(jobs);
    res.json({ success: true, data: groups });
  } catch (err) {
    next(err);
  }
};
