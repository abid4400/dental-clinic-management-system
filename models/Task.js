const mongoose = require('mongoose');
const softDelete = require('./plugins/softDelete');

const TASK_CATEGORIES = [
  'cleaning',
  'extraction',
  'root-canal',
  'implant',
  'orthodontics',
  'surgery',
  'follow-up',
  'emergency',
  'general',
];
const TASK_STATUSES = ['pending', 'in-progress', 'completed', 'cancelled'];
const TASK_PRIORITIES = ['low', 'medium', 'high', 'emergency'];

const AttachmentSchema = new mongoose.Schema(
  {
    label: { type: String, trim: true, default: '' },
    mimeType: { type: String, default: '' },
    data: { type: String, required: true }, // base64 data URI
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

const TaskSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Title is required'],
      trim: true,
    },
    description: { type: String, trim: true, default: '' },

    // Legacy free-text fields kept so pre-upgrade tasks still render.
    // New tasks populate the ObjectId refs below and denormalize the
    // display names into these fields for cheap list rendering.
    patientName: { type: String, trim: true, default: '' },
    doctorName: { type: String, trim: true, default: '' },
    dateTime: { type: Date }, // legacy appointment date; new tasks use dueDate

    patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', index: true },
    assignedDentist: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
    assignedAssistant: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },

    category: {
      type: String,
      enum: TASK_CATEGORIES,
      default: 'general',
      index: true,
    },
    status: {
      type: String,
      enum: TASK_STATUSES,
      default: 'pending',
      index: true,
    },
    priority: {
      type: String,
      enum: TASK_PRIORITIES,
      default: 'medium',
      index: true,
    },
    dueDate: { type: Date, index: true },
    completedAt: { type: Date },
    estimatedDuration: { type: Number, min: 0 }, // minutes
    actualDuration: { type: Number, min: 0 }, // minutes
    // Kanban ordering within a status column.
    order: { type: Number, default: 0 },
    cost: { type: Number, min: 0, default: 0 },
    notes: { type: String, trim: true, default: '' },
    photo: { type: String, default: '' }, // legacy single photo (base64 data URI)
    attachments: [AttachmentSchema],
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

TaskSchema.plugin(softDelete);

// Overdue is derived, never stored, so it can't go stale.
TaskSchema.virtual('isOverdue').get(function () {
  const due = this.dueDate || this.dateTime;
  if (!due) return false;
  return due.getTime() < Date.now() && !['completed', 'cancelled'].includes(this.status);
});

// Effective due date across legacy and new tasks.
TaskSchema.virtual('effectiveDueDate').get(function () {
  return this.dueDate || this.dateTime || null;
});

TaskSchema.set('toJSON', { virtuals: true });
TaskSchema.set('toObject', { virtuals: true });

TaskSchema.index({ status: 1, dueDate: 1 });
TaskSchema.index({ title: 'text', patientName: 'text', doctorName: 'text' });

TaskSchema.pre('save', function (next) {
  if (this.isModified('status')) {
    if (this.status === 'completed' && !this.completedAt) this.completedAt = new Date();
    if (this.status !== 'completed') this.completedAt = undefined;
  }
  next();
});

module.exports = mongoose.model('Task', TaskSchema);
module.exports.TASK_CATEGORIES = TASK_CATEGORIES;
module.exports.TASK_STATUSES = TASK_STATUSES;
module.exports.TASK_PRIORITIES = TASK_PRIORITIES;
