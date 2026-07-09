const Task = require('../models/Task');
const Patient = require('../models/Patient');
const Appointment = require('../models/Appointment');
const User = require('../models/User');
const InventoryItem = require('../models/InventoryItem');
const ActivityLog = require('../models/ActivityLog');
const TreatmentRecord = require('../models/TreatmentRecord');
const { ROLES } = require('../config/roles');

function startOfDay(d = new Date()) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}
function endOfDay(d = new Date()) {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}
function monthsBack(n) {
  const d = new Date();
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  d.setMonth(d.getMonth() - n);
  return d;
}

exports.index = async (req, res, next) => {
  try {
    const role = req.user.role || ROLES.ADMIN;
    const now = new Date();

    // Role scoping: dentists see their own schedule/tasks, assistants their
    // assigned tasks; admin & receptionist see the whole clinic.
    const taskScope = {};
    const apptScope = {};
    if (role === ROLES.DENTIST) {
      taskScope.assignedDentist = req.user._id;
      apptScope.dentist = req.user._id;
    } else if (role === ROLES.ASSISTANT) {
      taskScope.assignedAssistant = req.user._id;
    }

    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const [
      todaysAppointments,
      pendingTasks,
      inProgressTasks,
      completedTasksMonth,
      overdueTasks,
      totalPatients,
      totalDentists,
      revenueMonthAgg,
      lowStockCount,
      upcomingAppointments,
      recentTasks,
      recentPatients,
      recentActivity,
      taskStatusAgg,
      tasksByMonthAgg,
      apptsByDayAgg,
    ] = await Promise.all([
      Appointment.countDocuments({ ...apptScope, start: { $gte: startOfDay(), $lte: endOfDay() }, status: { $nin: ['cancelled'] } }),
      Task.countDocuments({ ...taskScope, status: 'pending' }),
      Task.countDocuments({ ...taskScope, status: 'in-progress' }),
      Task.countDocuments({ ...taskScope, status: 'completed', completedAt: { $gte: monthStart } }),
      Task.countDocuments({ ...taskScope, status: { $in: ['pending', 'in-progress'] }, dueDate: { $lt: now } }),
      Patient.countDocuments({}),
      User.countDocuments({ role: ROLES.DENTIST, isActive: { $ne: false } }),
      TreatmentRecord.aggregate([
        { $match: { isDeleted: { $ne: true }, visitDate: { $gte: monthStart } } },
        { $group: { _id: null, total: { $sum: '$cost' } } },
      ]),
      InventoryItem.aggregate([
        { $match: { isDeleted: { $ne: true }, $expr: { $lte: ['$quantity', '$minQuantity'] } } },
        { $count: 'n' },
      ]),
      Appointment.find({ ...apptScope, start: { $gte: now }, status: { $in: ['scheduled', 'checked-in'] } })
        .sort({ start: 1 })
        .limit(5)
        .populate('patient', 'fullName patientId')
        .populate('dentist', 'name username'),
      Task.find(taskScope).sort({ createdAt: -1 }).limit(5).populate('patient', 'fullName'),
      Patient.find({}).sort({ createdAt: -1 }).limit(5),
      ActivityLog.find({}).sort({ createdAt: -1 }).limit(8).populate('user', 'name username'),
      Task.aggregate([
        { $match: { isDeleted: { $ne: true } } },
        { $group: { _id: '$status', n: { $sum: 1 } } },
      ]),
      Task.aggregate([
        { $match: { isDeleted: { $ne: true }, status: 'completed', completedAt: { $gte: monthsBack(5) } } },
        { $group: { _id: { y: { $year: '$completedAt' }, m: { $month: '$completedAt' } }, n: { $sum: 1 } } },
        { $sort: { '_id.y': 1, '_id.m': 1 } },
      ]),
      Appointment.aggregate([
        { $match: { isDeleted: { $ne: true }, start: { $gte: startOfDay(new Date(now.getTime() - 6 * 86400000)) } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$start' } }, n: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
    ]);

    // --- Chart payloads ---
    const statusOrder = ['pending', 'in-progress', 'completed', 'cancelled'];
    const statusCounts = Object.fromEntries(taskStatusAgg.map((s) => [s._id, s.n]));
    const taskStatusChart = {
      labels: ['Pending', 'In Progress', 'Completed', 'Cancelled', 'Overdue'],
      data: [...statusOrder.map((s) => statusCounts[s] || 0), overdueTasks],
    };

    const monthLabels = [];
    const monthData = [];
    for (let i = 5; i >= 0; i--) {
      const d = monthsBack(i);
      monthLabels.push(d.toLocaleDateString('en-US', { month: 'short' }));
      const hit = tasksByMonthAgg.find((r) => r._id.y === d.getFullYear() && r._id.m === d.getMonth() + 1);
      monthData.push(hit ? hit.n : 0);
    }

    const weekLabels = [];
    const weekData = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 86400000);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      weekLabels.push(d.toLocaleDateString('en-US', { weekday: 'short' }));
      const hit = apptsByDayAgg.find((r) => r._id === key);
      weekData.push(hit ? hit.n : 0);
    }

    res.render('dashboard/index', {
      title: 'Dashboard',
      stats: {
        todaysAppointments,
        pendingTasks,
        inProgressTasks,
        completedTasksMonth,
        overdueTasks,
        totalPatients,
        totalDentists,
        revenueMonth: revenueMonthAgg[0] ? revenueMonthAgg[0].total : 0,
        lowStockCount: lowStockCount[0] ? lowStockCount[0].n : 0,
      },
      upcomingAppointments,
      recentTasks,
      recentPatients,
      recentActivity,
      charts: {
        taskStatus: taskStatusChart,
        tasksByMonth: { labels: monthLabels, data: monthData },
        apptsByWeek: { labels: weekLabels, data: weekData },
      },
    });
  } catch (err) {
    next(err);
  }
};
