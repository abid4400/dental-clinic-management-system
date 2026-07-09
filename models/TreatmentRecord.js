const mongoose = require('mongoose');
const softDelete = require('./plugins/softDelete');
const Counter = require('./Counter');

/**
 * One clinical visit in a patient's treatment history: diagnosis, treatment
 * performed, medication, dentist notes, attachments (photos/X-rays) and the
 * billed amount (which drives revenue analytics).
 */
const TreatmentAttachmentSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: ['image', 'xray', 'other'], default: 'image' },
    label: { type: String, trim: true, default: '' },
    mimeType: { type: String, default: '' },
    data: { type: String, required: true }, // base64 data URI
  },
  { timestamps: true }
);

const TreatmentRecordSchema = new mongoose.Schema(
  {
    invoiceNumber: { type: String, unique: true, index: true },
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
    appointment: { type: mongoose.Schema.Types.ObjectId, ref: 'Appointment' },
    prescription: { type: mongoose.Schema.Types.ObjectId, ref: 'Prescription' },
    visitDate: { type: Date, default: Date.now, index: true },
    diagnosis: { type: String, trim: true, default: '' },
    treatment: {
      type: String,
      required: [true, 'Treatment is required'],
      trim: true,
    },
    medication: { type: String, trim: true, default: '' },
    notes: { type: String, trim: true, default: '' },
    cost: { type: Number, min: 0, default: 0 },
    durationMinutes: { type: Number, min: 0 },
    attachments: [TreatmentAttachmentSchema],
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

TreatmentRecordSchema.plugin(softDelete);

TreatmentRecordSchema.index({ patient: 1, visitDate: -1 });

TreatmentRecordSchema.pre('save', async function (next) {
  if (!this.invoiceNumber) {
    this.invoiceNumber = await Counter.next('invoice', 'INV');
  }
  next();
});

module.exports = mongoose.model('TreatmentRecord', TreatmentRecordSchema);
