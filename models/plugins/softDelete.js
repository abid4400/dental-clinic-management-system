/**
 * Soft-delete plugin: documents are flagged instead of destroyed so patient
 * and clinical records remain auditable.
 *
 * All find/count queries automatically exclude soft-deleted documents unless
 * the query explicitly sets an `isDeleted` condition (e.g. a trash view using
 * .find({ isDeleted: true }) or an audit query using { isDeleted: { $in: [true, false] } }).
 */
module.exports = function softDelete(schema) {
  schema.add({
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
    deletedBy: { type: require('mongoose').Schema.Types.ObjectId, ref: 'User', default: null },
  });

  schema.pre(/^find|^count/, function (next) {
    if (this.getFilter().isDeleted === undefined) {
      this.where({ isDeleted: { $ne: true } });
    }
    next();
  });

  schema.methods.softDelete = function (userId) {
    this.isDeleted = true;
    this.deletedAt = new Date();
    if (userId) this.deletedBy = userId;
    return this.save();
  };

  schema.methods.restore = function () {
    this.isDeleted = false;
    this.deletedAt = null;
    this.deletedBy = null;
    return this.save();
  };
};
