const mongoose = require('mongoose');
const softDelete = require('./plugins/softDelete');
const Counter = require('./Counter');

const MedicineSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'Medicine name is required'], trim: true },
    dosage: { type: String, trim: true, default: '' }, // e.g. 500mg
    frequency: { type: String, trim: true, default: '' }, // e.g. 3x daily
    duration: { type: String, trim: true, default: '' }, // e.g. 7 days
    instructions: { type: String, trim: true, default: '' }, // e.g. after meals
  },
  { _id: false }
);

const PrescriptionSchema = new mongoose.Schema(
  {
    prescriptionNumber: { type: String, unique: true, index: true },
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
    date: { type: Date, default: Date.now },
    diagnosis: { type: String, trim: true, default: '' },
    medicines: {
      type: [MedicineSchema],
      validate: [(v) => v.length > 0, 'At least one medicine is required'],
    },
    notes: { type: String, trim: true, default: '' },
  },
  { timestamps: true }
);

PrescriptionSchema.plugin(softDelete);

PrescriptionSchema.pre('save', async function (next) {
  if (!this.prescriptionNumber) {
    this.prescriptionNumber = await Counter.next('prescription', 'RX');
  }
  next();
});

module.exports = mongoose.model('Prescription', PrescriptionSchema);
