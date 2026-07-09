const express = require('express');
const router = express.Router();
const Setting = require('../models/Setting');
const User = require('../models/User');
const Patient = require('../models/Patient');
const TreatmentRecord = require('../models/TreatmentRecord');
const { ROLES } = require('../config/roles');

/** Public landing page; logged-in staff go straight to their dashboard. */
router.get('/', async (req, res, next) => {
  try {
    if (req.isAuthenticated && req.isAuthenticated()) {
      return res.redirect('/dashboard');
    }
    const [settings, dentists, patientCount, visitCount] = await Promise.all([
      Setting.get().catch(() => null),
      User.find({ role: ROLES.DENTIST, isActive: { $ne: false } })
        .sort({ name: 1 })
        .limit(4)
        .select('name username specialization avatar bio')
        .catch(() => []),
      Patient.estimatedDocumentCount().catch(() => 0),
      TreatmentRecord.estimatedDocumentCount().catch(() => 0),
    ]);
    res.render('landing', {
      title: 'Welcome',
      layout: false,
      settings,
      dentists,
      stats: { patients: patientCount, visits: visitCount, dentists: dentists.length },
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
