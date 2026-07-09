const mongoose = require('mongoose');

/**
 * Atomic sequence generator for human-readable IDs
 * (e.g. patient "PT-000042", prescription "RX-000007").
 */
const CounterSchema = new mongoose.Schema({
  _id: { type: String, required: true }, // sequence name, e.g. 'patient'
  seq: { type: Number, default: 0 },
});

CounterSchema.statics.next = async function (name, prefix, width = 6) {
  const counter = await this.findByIdAndUpdate(
    name,
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return `${prefix}-${String(counter.seq).padStart(width, '0')}`;
};

module.exports = mongoose.model('Counter', CounterSchema);
