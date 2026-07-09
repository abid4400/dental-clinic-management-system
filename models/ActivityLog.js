const mongoose = require('mongoose');

const ActivityLogSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
    // e.g. 'user.login', 'task.created', 'patient.updated', 'report.generated'
    action: { type: String, required: true, index: true },
    entityType: { type: String, default: '' }, // 'Task' | 'Patient' | ...
    entityId: { type: mongoose.Schema.Types.ObjectId },
    description: { type: String, trim: true, default: '' },
    ip: { type: String, default: '' },
  },
  { timestamps: true }
);

ActivityLogSchema.index({ createdAt: -1 });

module.exports = mongoose.model('ActivityLog', ActivityLogSchema);
