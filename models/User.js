const mongoose = require('mongoose');
const { ALL_ROLES } = require('../config/roles');

const UserSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    password: {
      type: String,
      required: true,
    },
    name: {
      type: String,
      trim: true,
      default: '',
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
      index: true,
    },
    phone: {
      type: String,
      trim: true,
      default: '',
    },
    // Legacy accounts created before RBAC existed have no role field, so the
    // schema default keeps them fully functional (they were de-facto admins).
    // New registrations always set the role explicitly in the controller.
    role: {
      type: String,
      enum: ALL_ROLES,
      default: 'admin',
    },
    specialization: {
      type: String,
      trim: true,
      default: '',
    },
    // Small avatar stored as a base64 data URI, consistent with how the
    // original app stored task photos (no external file storage required).
    avatar: {
      type: String,
      default: '',
    },
    bio: {
      type: String,
      trim: true,
      default: '',
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    isVerified: {
      type: Boolean,
      default: false,
    },
    emailVerifyToken: String,
    emailVerifyExpires: Date,
    resetPasswordToken: String,
    resetPasswordExpires: Date,
    lastLoginAt: Date,
    preferences: {
      theme: { type: String, enum: ['light', 'dark', 'system'], default: 'system' },
      language: { type: String, default: 'en' },
      emailNotifications: { type: Boolean, default: true },
      inAppNotifications: { type: Boolean, default: true },
    },
  },
  { timestamps: true }
);

UserSchema.virtual('displayName').get(function () {
  return this.name || this.username;
});

UserSchema.index({ role: 1, isActive: 1 });

module.exports = mongoose.model('User', UserSchema);
