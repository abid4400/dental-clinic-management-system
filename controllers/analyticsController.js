const Task = require('../models/Task');
const Patient = require('../models/Patient');
const Appointment = require('../models/Appointment');
const TreatmentRecord = require('../models/TreatmentRecord');
const User = require('../models/User');
const { ROLES } = require('../config/roles');
const insights = require('../services/insightsService');

function monthStart(offset) {
  const d = new Date();
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  d.setMonth(d.getMonth() - offset);
  return d;
}

/** Aggregate documents into per-month counts/sums over the last N months. */
async function monthlySeries(Model, dateField, months = 12, sumField = null) {
  const since = monthStart(months - 1);
  const rows = await Model.aggregate([
    { $match: { isDeleted: { $ne: true }, [dateField]: { $gte: since } } },
    {
      $group: {
        _id: { y: { $year: `$${dateField}` }, m: { $month: `$${dateField}` } },
        value: sumField ? { $sum: `$${sumField}` } : { $sum: 1 },
      },
    },
  ]);
  const labels = [];
  const data = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = monthStart(i);
    labels.push(d.toLocaleDateString('en-US', { month: 'short', year: months > 6 ? '2-digit' : undefined }));
    const hit = rows.find((r) => r._id.y === d.getFullYear() && r._id.m === d.getMonth() + 1);
    data.push(hit ? Math.round(hit.value * 100) / 100 : 0);
  }
  return { labels, data };
}

exports.index = async (req, res, next) => {
  try {
    const now = new Date();
    const thisMonth = monthStart(0);
    const lastMonth = monthStart(1);

    const [
      patientGrowth,
      appointmentTrend,
      revenueTrend,
      taskByCategory,
      dentistPerf,
      avgDurationAgg,
      monthCompare,
      overduePatients,
      followUps,
    ] = await Promise.all([
      monthlySeries(Patient, 'createdAt', 12),
      monthlySeries(Appointment, 'start', 12),
      monthlySeries(TreatmentRecord, 'visitDate', 12, 'cost'),
      Task.aggregate([
        { $match: { isDeleted: { $ne: true } } },
        { $group: { _id: '$category', total: { $sum: 1 }, completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } } } },
        { $sort: { total: -1 } },
      ]),
      (async () => {
        const dentists = await User.find({ role: ROLES.DENTIST, isActive: { $ne: false } }).select('name username');
        const perf = await Promise.all(
          dentists.map(async (d) => {
            const [completed, revenueAgg] = await Promise.all([
              Appointment.countDocuments({ dentist: d._id, status: 'completed' }),
              TreatmentRecord.aggregate([
                { $match: { isDeleted: { $ne: true }, dentist: d._id } },
                { $group: { _id: null, revenue: { $sum: '$cost' }, visits: { $sum: 1 } } },
              ]),
            ]);
            const agg = revenueAgg[0] || {};
            return { name: d.name || d.username, completed, revenue: agg.revenue || 0, visits: agg.visits || 0 };
          })
        );
        return perf.sort((a, b) => b.revenue - a.revenue).slice(0, 8);
      })(),
      TreatmentRecord.aggregate([
        { $match: { isDeleted: { $ne: true }, durationMinutes: { $gt: 0 } } },
        { $group: { _id: null, avg: { $avg: '$durationMinutes' } } },
      ]),
      (async () => {
        const countIn = (Model, field, from, to, extra = {}) =>
          Model.countDocuments({ ...extra, [field]: { $gte: from, $lt: to } });
        const sumIn = async (from, to) => {
          const agg = await TreatmentRecord.aggregate([
            { $match: { isDeleted: { $ne: true }, visitDate: { $gte: from, $lt: to } } },
            { $group: { _id: null, total: { $sum: '$cost' } } },
          ]);
          return agg[0] ? agg[0].total : 0;
        };
        const [pNow, pPrev, aNow, aPrev, tNow, tPrev, rNow, rPrev] = await Promise.all([
          countIn(Patient, 'createdAt', thisMonth, now),
          countIn(Patient, 'createdAt', lastMonth, thisMonth),
          countIn(Appointment, 'start', thisMonth, now),
          countIn(Appointment, 'start', lastMonth, thisMonth),
          countIn(Task, 'completedAt', thisMonth, now, { status: 'completed' }),
          countIn(Task, 'completedAt', lastMonth, thisMonth, { status: 'completed' }),
          sumIn(thisMonth, now),
          sumIn(lastMonth, thisMonth),
        ]);
        const delta = (cur, prev) => (prev === 0 ? (cur > 0 ? 100 : 0) : Math.round(((cur - prev) / prev) * 100));
        return [
          { label: 'New Patients', current: pNow, previous: pPrev, delta: delta(pNow, pPrev) },
          { label: 'Appointments', current: aNow, previous: aPrev, delta: delta(aNow, aPrev) },
          { label: 'Tasks Completed', current: tNow, previous: tPrev, delta: delta(tNow, tPrev) },
          { label: 'Revenue', current: rNow, previous: rPrev, delta: delta(rNow, rPrev), money: true },
        ];
      })(),
      insights.overduePatients(180, 8).catch(() => []),
      insights.suggestedFollowUps(8).catch(() => []),
    ]);

    res.render('analytics/index', {
      title: 'Analytics',
      charts: {
        patientGrowth,
        appointmentTrend,
        revenueTrend,
        taskByCategory: {
          labels: taskByCategory.map((c) => c._id.replace('-', ' ')),
          total: taskByCategory.map((c) => c.total),
          completed: taskByCategory.map((c) => c.completed),
        },
        dentistPerf: {
          labels: dentistPerf.map((d) => d.name),
          completed: dentistPerf.map((d) => d.completed),
          revenue: dentistPerf.map((d) => d.revenue),
        },
      },
      avgTreatmentTime: avgDurationAgg[0] ? Math.round(avgDurationAgg[0].avg) : null,
      monthCompare,
      overduePatients,
      followUps,
    });
  } catch (err) {
    next(err);
  }
};
