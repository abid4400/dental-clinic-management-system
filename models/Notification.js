const mongoose = require('mongoose');

const NOTIFICATION_TYPES = [
  'appointment-new',
  'appointment-reminder',
  'appointment-cancelled',
  'task-assigned',
  'task-overdue',
  'task-completed',
  'patient-followup',
  'inventory-low',
  'system',
];

const NotificationSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: NOTIFICATION_TYPES,
      default: 'system',
    },
    title: { type: String, required: true, trim: true },
    message: { type: String, trim: true, default: '' },
    link: { type: String, trim: true, default: '' },
    isRead: { type: Boolean, default: false, index: true },
    readAt: { type: Date },
  },
  { timestamps: true }
);

NotificationSchema.index({ user: 1, isRead: 1, createdAt: -1 });

module.exports = mongoose.model('Notification', NotificationSchema);
module.exports.NOTIFICATION_TYPES = NOTIFICATION_TYPES;
