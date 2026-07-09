const Task = require('../models/Task');
const Patient = require('../models/Patient');
const User = require('../models/User');
const { TASK_CATEGORIES, TASK_STATUSES, TASK_PRIORITIES } = require('../models/Task');
const { ROLES } = require('../config/roles');
const { fileToDataUri } = require('../utils/datauri');
const { parsePage, buildPagination } = require('../utils/pagination');
const { logActivity } = require('../services/activityService');
const { notifyUser } = require('../services/notificationService');

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isObjectId = (v) => /^[0-9a-f]{24}$/i.test(v || '');

/** Assistants see their assigned tasks; dentists theirs; admin/reception all. */
function scopeForRole(req) {
  const role = req.user.role || ROLES.ADMIN;
  if (role === ROLES.ASSISTANT) return { assignedAssistant: req.user._id };
  if (role === ROLES.DENTIST) {
    return { $or: [{ assignedDentist: req.user._id }, { createdBy: req.user._id }] };
  }
  return {};
}

/** Assistants may only touch their own tasks; everyone else per authorize(). */
function canTouch(req, task) {
  const role = req.user.role || ROLES.ADMIN;
  if (role !== ROLES.ASSISTANT) return true;
  return task.assignedAssistant && String(task.assignedAssistant) === String(req.user._id);
}

async function loadFormOptions() {
  const [patients, dentists, assistants] = await Promise.all([
    Patient.find({}).sort({ fullName: 1 }).select('fullName patientId'),
    User.find({ role: ROLES.DENTIST, isActive: { $ne: false } }).sort({ name: 1 }).select('name username'),
    User.find({ role: ROLES.ASSISTANT, isActive: { $ne: false } }).sort({ name: 1 }).select('name username'),
  ]);
  return { patients, dentists, assistants };
}

/** Build a Task payload from a form/API body, denormalizing display names. */
async function taskPayload(body) {
  const payload = {
    title: (body.title || '').trim(),
    description: (body.description || '').trim(),
    category: TASK_CATEGORIES.includes(body.category) ? body.category : 'general',
    priority: TASK_PRIORITIES.includes(body.priority) ? body.priority : 'medium',
    status: TASK_STATUSES.includes(body.status) ? body.status : 'pending',
    dueDate: body.dueDate ? new Date(body.dueDate) : undefined,
    estimatedDuration: Math.max(0, Number(body.estimatedDuration) || 0) || undefined,
    actualDuration: Math.max(0, Number(body.actualDuration) || 0) || undefined,
    cost: Math.max(0, Number(body.cost) || 0),
    notes: (body.notes || '').trim(),
  };

  payload.patient = isObjectId(body.patient) ? body.patient : null;
  payload.assignedDentist = isObjectId(body.assignedDentist) ? body.assignedDentist : null;
  payload.assignedAssistant = isObjectId(body.assignedAssistant) ? body.assignedAssistant : null;

  // Denormalized names keep legacy list rendering (and legacy API clients) working.
  if (payload.patient) {
    const p = await Patient.findById(payload.patient).select('fullName');
    payload.patientName = p ? p.fullName : '';
  } else if (body.patientName !== undefined) {
    payload.patientName = (body.patientName || '').trim();
  }
  if (payload.assignedDentist) {
    const d = await User.findById(payload.assignedDentist).select('name username');
    payload.doctorName = d ? d.name || d.username : '';
  } else if (body.doctorName !== undefined) {
    payload.doctorName = (body.doctorName || '').trim();
  }
  // Legacy field: keep accepting dateTime from old API clients.
  if (body.dateTime) payload.dateTime = new Date(body.dateTime);

  return payload;
}

function notifyAssignees(req, task, isNew) {
  const payload = {
    type: 'task-assigned',
    title: isNew ? 'New task assigned to you' : 'A task you\'re assigned to was updated',
    message: task.title,
    link: `/tasks/${task._id}/edit`,
  };
  [task.assignedDentist, task.assignedAssistant]
    .filter((id) => id && String(id) !== String(req.user._id))
    .forEach((id) => notifyUser(id, payload));
}

// ---------- JSON API Handlers (used by routes/api.js) ----------

exports.apiGetAllTasks = async (req, res, next) => {
  try {
    const tasks = await Task.find().sort({ dueDate: 1, dateTime: 1 });
    res.status(200).json({ success: true, data: tasks });
  } catch (err) {
    next(err);
  }
};

exports.apiGetTask = async (req, res, next) => {
  try {
    const task = await Task.findById(req.params.id);
    if (!task) {
      return res.status(404).json({ success: false, message: 'Task not found' });
    }
    res.status(200).json({ success: true, data: task });
  } catch (err) {
    next(err);
  }
};

exports.apiCreateTask = async (req, res, next) => {
  try {
    const payload = await taskPayload(req.body);
    const task = await Task.create({ ...payload, createdBy: req.user?._id });
    logActivity(req, 'task.created', { entityType: 'Task', entityId: task._id, description: `Created task "${task.title}" (API)` });
    notifyAssignees(req, task, true);
    res.status(201).json({ success: true, data: task });
  } catch (err) {
    if (err.name === 'ValidationError') {
      return res.status(400).json({ success: false, message: err.message });
    }
    next(err);
  }
};

exports.apiUpdateTask = async (req, res, next) => {
  try {
    const existing = await Task.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Task not found' });
    }
    if (!canTouch(req, existing)) {
      return res.status(403).json({ success: false, message: 'Forbidden' });
    }
    const payload = await taskPayload({ ...existing.toObject(), ...req.body });
    Object.assign(existing, payload);
    await existing.save();
    res.status(200).json({ success: true, data: existing });
  } catch (err) {
    if (err.name === 'ValidationError') {
      return res.status(400).json({ success: false, message: err.message });
    }
    next(err);
  }
};

exports.apiDeleteTask = async (req, res, next) => {
  try {
    const task = await Task.findById(req.params.id);
    if (!task) {
      return res.status(404).json({ success: false, message: 'Task not found' });
    }
    if (!canTouch(req, task)) {
      return res.status(403).json({ success: false, message: 'Forbidden' });
    }
    await task.softDelete(req.user?._id);
    res.status(200).json({ success: true, message: 'Task deleted', data: task });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/tasks/reorder — kanban drag & drop.
 * Body: { id, status, order: [taskIds in column order] }
 */
exports.apiReorder = async (req, res, next) => {
  try {
    const { id, status, order } = req.body;
    if (!isObjectId(id) || !TASK_STATUSES.includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid payload' });
    }
    const task = await Task.findById(id);
    if (!task) return res.status(404).json({ success: false, message: 'Task not found' });
    if (!canTouch(req, task)) return res.status(403).json({ success: false, message: 'Forbidden' });

    const statusChanged = task.status !== status;
    task.status = status;
    await task.save();

    if (Array.isArray(order)) {
      await Promise.all(
        order.filter(isObjectId).map((taskId, index) =>
          Task.updateOne({ _id: taskId, status }, { order: index })
        )
      );
    }

    if (statusChanged) {
      logActivity(req, `task.${status}`, {
        entityType: 'Task',
        entityId: task._id,
        description: `Moved "${task.title}" to ${status}`,
      });
      if (status === 'completed' && task.createdBy && String(task.createdBy) !== String(req.user._id)) {
        notifyUser(task.createdBy, {
          type: 'task-completed',
          title: 'Task completed',
          message: task.title,
          link: `/tasks/${task._id}/edit`,
        });
      }
    }
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};

// ---------- Server-Rendered (EJS) Handlers ----------

exports.renderTaskList = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePage(req.query, 12);
    const filter = { ...scopeForRole(req) };

    if (TASK_STATUSES.includes(req.query.status)) filter.status = req.query.status;
    if (TASK_PRIORITIES.includes(req.query.priority)) filter.priority = req.query.priority;
    if (TASK_CATEGORIES.includes(req.query.category)) filter.category = req.query.category;
    if (isObjectId(req.query.dentist)) filter.assignedDentist = req.query.dentist;
    if (isObjectId(req.query.patient)) filter.patient = req.query.patient;
    if (req.query.overdue === '1') {
      filter.status = { $in: ['pending', 'in-progress'] };
      filter.$and = [{ $or: [{ dueDate: { $lt: new Date() } }, { dueDate: null, dateTime: { $lt: new Date() } }] }];
    }
    const q = (req.query.q || '').trim();
    if (q) {
      const rx = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ title: rx }, { patientName: rx }, { doctorName: rx }, { description: rx }];
    }

    const [tasks, total, { dentists }] = await Promise.all([
      Task.find(filter)
        .sort({ dueDate: 1, dateTime: 1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('patient', 'fullName patientId')
        .populate('assignedDentist', 'name username')
        .populate('assignedAssistant', 'name username'),
      Task.countDocuments(filter),
      loadFormOptions(),
    ]);

    res.render('tasks/index', {
      title: 'Tasks',
      tasks,
      dentists,
      categories: TASK_CATEGORIES,
      statuses: TASK_STATUSES,
      priorities: TASK_PRIORITIES,
      filters: {
        q,
        status: req.query.status || '',
        priority: req.query.priority || '',
        category: req.query.category || '',
        dentist: req.query.dentist || '',
        overdue: req.query.overdue || '',
      },
      pagination: buildPagination(page, limit, total, req),
    });
  } catch (err) {
    next(err);
  }
};

exports.renderKanban = async (req, res, next) => {
  try {
    const tasks = await Task.find(scopeForRole(req))
      .sort({ order: 1, createdAt: -1 })
      .populate('patient', 'fullName')
      .populate('assignedDentist', 'name username')
      .populate('assignedAssistant', 'name username');

    const columns = TASK_STATUSES.map((status) => ({
      status,
      tasks: tasks.filter((t) => t.status === status),
    }));
    res.render('tasks/kanban', { title: 'Kanban Board', columns });
  } catch (err) {
    next(err);
  }
};

exports.renderPrintReport = async (req, res, next) => {
  try {
    const tasks = await Task.find(scopeForRole(req))
      .sort({ dueDate: 1, dateTime: 1 })
      .populate('patient', 'fullName patientId')
      .populate('assignedDentist', 'name username');
    const generatedAt = new Date();
    // Standalone printable page — rendered without the app chrome.
    res.render('tasks/print', { title: 'Task Report', tasks, generatedAt, layout: false });
  } catch (err) {
    next(err);
  }
};

exports.renderCreateForm = async (req, res, next) => {
  try {
    const options = await loadFormOptions();
    res.render('tasks/form', {
      title: 'New Task',
      task: null,
      preselectedPatient: req.query.patient || '',
      categories: TASK_CATEGORIES,
      statuses: TASK_STATUSES,
      priorities: TASK_PRIORITIES,
      ...options,
    });
  } catch (err) {
    next(err);
  }
};

exports.renderEditForm = async (req, res, next) => {
  try {
    const task = await Task.findById(req.params.id)
      .populate('patient', 'fullName patientId')
      .populate('assignedDentist', 'name username')
      .populate('assignedAssistant', 'name username');
    if (!task) {
      req.flash('error_msg', 'Task not found.');
      return res.redirect('/tasks');
    }
    if (!canTouch(req, task)) {
      req.flash('error_msg', 'You can only edit tasks assigned to you.');
      return res.redirect('/tasks');
    }
    const options = await loadFormOptions();
    res.render('tasks/form', {
      title: 'Edit Task',
      task,
      preselectedPatient: '',
      categories: TASK_CATEGORIES,
      statuses: TASK_STATUSES,
      priorities: TASK_PRIORITIES,
      ...options,
    });
  } catch (err) {
    next(err);
  }
};

exports.handleCreate = async (req, res, next) => {
  try {
    const payload = await taskPayload(req.body);
    const photo = fileToDataUri(req.file);
    if (photo) payload.photo = photo;

    const task = await Task.create({ ...payload, createdBy: req.user?._id });
    logActivity(req, 'task.created', { entityType: 'Task', entityId: task._id, description: `Created task "${task.title}"` });
    notifyAssignees(req, task, true);
    req.flash('success_msg', 'Task created successfully.');
    res.redirect('/tasks');
  } catch (err) {
    if (err.name === 'ValidationError') {
      req.flash('error_msg', err.message);
      return res.redirect('/tasks/new');
    }
    next(err);
  }
};

exports.handleUpdate = async (req, res, next) => {
  try {
    const task = await Task.findById(req.params.id);
    if (!task) {
      req.flash('error_msg', 'Task not found.');
      return res.redirect('/tasks');
    }
    if (!canTouch(req, task)) {
      req.flash('error_msg', 'You can only update tasks assigned to you.');
      return res.redirect('/tasks');
    }

    const before = { assignedDentist: String(task.assignedDentist || ''), assignedAssistant: String(task.assignedAssistant || '') };
    const payload = await taskPayload(req.body);
    const photo = fileToDataUri(req.file);
    if (photo) payload.photo = photo;
    if (req.body.removePhoto === 'true' && !photo) payload.photo = '';

    Object.assign(task, payload);
    await task.save();

    logActivity(req, 'task.updated', { entityType: 'Task', entityId: task._id, description: `Updated task "${task.title}"` });
    const newlyAssigned =
      String(task.assignedDentist || '') !== before.assignedDentist ||
      String(task.assignedAssistant || '') !== before.assignedAssistant;
    if (newlyAssigned) notifyAssignees(req, task, true);

    req.flash('success_msg', 'Task updated successfully.');
    res.redirect('/tasks');
  } catch (err) {
    if (err.name === 'ValidationError') {
      req.flash('error_msg', err.message);
      return res.redirect(`/tasks/${req.params.id}/edit`);
    }
    next(err);
  }
};

/** Quick status transitions from the list (start / complete / cancel / reopen). */
exports.handleStatus = async (req, res, next) => {
  try {
    const status = req.body.status;
    if (!TASK_STATUSES.includes(status)) {
      req.flash('error_msg', 'Invalid status.');
      return res.redirect('/tasks');
    }
    const task = await Task.findById(req.params.id);
    if (!task) {
      req.flash('error_msg', 'Task not found.');
      return res.redirect('/tasks');
    }
    if (!canTouch(req, task)) {
      req.flash('error_msg', 'You can only update tasks assigned to you.');
      return res.redirect('/tasks');
    }

    task.status = status;
    if (status === 'completed' && req.body.actualDuration) {
      task.actualDuration = Math.max(0, Number(req.body.actualDuration) || 0) || task.actualDuration;
    }
    await task.save();

    logActivity(req, `task.${status}`, { entityType: 'Task', entityId: task._id, description: `"${task.title}" marked ${status}` });
    if (status === 'completed' && task.createdBy && String(task.createdBy) !== String(req.user._id)) {
      notifyUser(task.createdBy, { type: 'task-completed', title: 'Task completed', message: task.title, link: `/tasks/${task._id}/edit` });
    }
    req.flash('success_msg', `Task marked ${status}.`);
    res.redirect(req.get('Referer') || '/tasks');
  } catch (err) {
    next(err);
  }
};

exports.handleDelete = async (req, res, next) => {
  try {
    const task = await Task.findById(req.params.id);
    if (task) {
      if (!canTouch(req, task)) {
        req.flash('error_msg', 'You can only delete tasks assigned to you.');
        return res.redirect('/tasks');
      }
      await task.softDelete(req.user._id);
      logActivity(req, 'task.deleted', { entityType: 'Task', entityId: task._id, description: `Deleted task "${task.title}"` });
      req.flash('success_msg', 'Task deleted successfully.');
    }
    res.redirect('/tasks');
  } catch (err) {
    next(err);
  }
};
