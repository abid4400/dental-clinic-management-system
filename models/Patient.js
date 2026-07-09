const mongoose = require('mongoose');
const softDelete = require('./plugins/softDelete');
const Counter = require('./Counter');

const DocumentSchema = new mongoose.Schema(
  {
    // Category drives which tab the file appears under on the patient profile.
    kind: {
      type: String,
      enum: ['document', 'xray', 'prescription', 'lab-report', 'medical-record', 'invoice'],
      default: 'document',
    },
    label: { type: String, trim: true, default: '' },
    mimeType: { type: String, default: '' },
    // Stored as a base64 data URI, consistent with the app's existing
    // storage approach (multer memory storage, no external file host).
    data: { type: String, required: true },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

const PatientSchema = new mongoose.Schema(
  {
    patientId: {
      type: String,
      unique: true,
      index: true,
    },
    fullName: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
    },
    photo: { type: String, default: '' }, // base64 data URI
    gender: {
      type: String,
      enum: ['male', 'female', 'other', ''],
      default: '',
    },
    dateOfBirth: { type: Date },
    phone: {
      type: String,
      required: [true, 'Phone number is required'],
      trim: true,
    },
    email: { type: String, trim: true, lowercase: true, default: '' },
    address: { type: String, trim: true, default: '' },
    bloodGroup: {
      type: String,
      enum: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', ''],
      default: '',
    },
    medicalHistory: { type: String, trim: true, default: '' },
    allergies: { type: String, trim: true, default: '' },
    insurance: {
      provider: { type: String, trim: true, default: '' },
      policyNumber: { type: String, trim: true, default: '' },
      notes: { type: String, trim: true, default: '' },
    },
    emergencyContact: {
      name: { type: String, trim: true, default: '' },
      phone: { type: String, trim: true, default: '' },
      relation: { type: String, trim: true, default: '' },
    },
    notes: { type: String, trim: true, default: '' },
    documents: [DocumentSchema],
    registeredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

PatientSchema.plugin(softDelete);

// Age derived from DOB so it never goes stale.
PatientSchema.virtual('age').get(function () {
  if (!this.dateOfBirth) return null;
  const diff = Date.now() - this.dateOfBirth.getTime();
  return Math.abs(new Date(diff).getUTCFullYear() - 1970);
});

PatientSchema.index({ fullName: 'text', phone: 'text', email: 'text', patientId: 'text' });
PatientSchema.index({ createdAt: -1 });

PatientSchema.pre('save', async function (next) {
  if (!this.patientId) {
    this.patientId = await Counter.next('patient', 'PT');
  }
  next();
});

module.exports = mongoose.model('Patient', PatientSchema);
