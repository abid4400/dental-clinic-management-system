const mongoose = require('mongoose');

const connectDB = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI, {
      // Skip Node's happy-eyeballs family auto-selection: its 250ms attempt
      // timeout aborts handshakes to distant Atlas regions (e.g. ~800ms RTT),
      // which surfaces as "Could not connect to any servers". Atlas is
      // IPv4-only, so pinning family 4 is always safe.
      family: 4,
    });
    console.log('MongoDB connected successfully');
  } catch (err) {
    console.error('MongoDB connection error:', err.message);
    process.exit(1);
  }
};

module.exports = connectDB;
