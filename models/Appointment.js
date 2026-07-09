const mongoose = require('mongoose');
const softDelete = require('./plugins/softDelete');

const APPOINTMENT_STATUSES = ['scheduled', 'checked-in', 'completed', 'cancelled', 'missed'];
const PRIORITIES = ['low', 'medium', 'high', 'emergency'];

const AppointmentSchema = new mongoose.Schema(
  {
    patient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
      required: [true, 'Patient is required'],
      index: true,
    },
    dentist: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Dentist is required'],
      index: true,
    },
    treatment: {
      type: String,
      required: [true, 'Treatment is required'],
      trim: true,
    },
    start: {
      type: Date,
      required: [true, 'Start date/time is required'],
      index: true,
    },
    end: { type: Date },
    room: { type: String, trim: true, default: '' },
    status: {
      type: String,
      enum: APPOINTMENT_STATUSES,
      default: 'scheduled',
      index: true,
    },
    priority: {
      type: String,
      enum: PRIORITIES,
      default: 'medium',
    },
    notes: { type: String, trim: true, default: '' },
    cost: { type: Number, min: 0, default: 0 },
    reminderSent: { type: Boolean, default: false },
    checkedInAt: { type: Date },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

AppointmentSchema.plugin(softDelete);

AppointmentSchema.index({ dentist: 1, start: 1 });
AppointmentSchema.index({ status: 1, start: 1 });

module.exports = mongoose.model('Appointment', AppointmentSchema);
module.exports.APPOINTMENT_STATUSES = APPOINTMENT_STATUSES;
module.exports.PRIORITIES = PRIORITIES;
