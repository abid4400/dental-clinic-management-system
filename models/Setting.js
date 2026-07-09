const mongoose = require('mongoose');

/**
 * Singleton document holding clinic-wide configuration (name, logo, working
 * hours, holidays). Always access through Setting.get() so the document is
 * lazily created with defaults on first use.
 */
const WorkingDaySchema = new mongoose.Schema(
  {
    day: {
      type: String,
      enum: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'],
      required: true,
    },
    open: { type: String, default: '09:00' }, // HH:mm
    close: { type: String, default: '17:00' },
    closed: { type: Boolean, default: false },
  },
  { _id: false }
);

const SettingSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'clinic', unique: true },
    clinicName: { type: String, trim: true, default: 'Bright Smile Dental Clinic' },
    tagline: { type: String, trim: true, default: 'Caring for every smile' },
    logo: { type: String, default: '' }, // base64 data URI
    address: { type: String, trim: true, default: '' },
    phone: { type: String, trim: true, default: '' },
    email: { type: String, trim: true, default: '' },
    website: { type: String, trim: true, default: '' },
    currency: { type: String, trim: true, default: 'USD' },
    workingHours: {
      type: [WorkingDaySchema],
      default: () =>
        ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].map(
          (day) => ({ day, open: '09:00', close: '17:00', closed: day === 'sunday' })
        ),
    },
    holidays: [
      {
        date: { type: Date, required: true },
        label: { type: String, trim: true, default: 'Clinic Holiday' },
      },
    ],
  },
  { timestamps: true }
);

SettingSchema.statics.get = async function () {
  let doc = await this.findOne({ key: 'clinic' });
  if (!doc) doc = await this.create({ key: 'clinic' });
  return doc;
};

module.exports = mongoose.model('Setting', SettingSchema);
