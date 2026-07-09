const mongoose = require('mongoose');
const softDelete = require('./plugins/softDelete');

const INVENTORY_CATEGORIES = [
  'consumables', // gloves, masks, needles
  'instruments', // mirrors, probes
  'medicine', // anesthesia, fillings, drugs
  'equipment',
  'other',
];

const InventoryItemSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Item name is required'],
      trim: true,
    },
    sku: { type: String, trim: true, default: '' },
    category: {
      type: String,
      enum: INVENTORY_CATEGORIES,
      default: 'consumables',
      index: true,
    },
    quantity: { type: Number, min: 0, default: 0 },
    unit: { type: String, trim: true, default: 'pcs' }, // pcs, boxes, ml...
    // At or below this level the item is flagged "low stock" and a
    // notification is raised for staff who manage inventory.
    minQuantity: { type: Number, min: 0, default: 5 },
    unitCost: { type: Number, min: 0, default: 0 },
    supplier: {
      name: { type: String, trim: true, default: '' },
      phone: { type: String, trim: true, default: '' },
      email: { type: String, trim: true, default: '' },
    },
    expiryDate: { type: Date },
    notes: { type: String, trim: true, default: '' },
    lastRestockedAt: { type: Date },
  },
  { timestamps: true }
);

InventoryItemSchema.plugin(softDelete);

InventoryItemSchema.virtual('isLowStock').get(function () {
  return this.quantity <= this.minQuantity;
});

InventoryItemSchema.virtual('isExpired').get(function () {
  return !!this.expiryDate && this.expiryDate.getTime() < Date.now();
});

InventoryItemSchema.set('toJSON', { virtuals: true });
InventoryItemSchema.set('toObject', { virtuals: true });

InventoryItemSchema.index({ name: 'text', sku: 'text' });

module.exports = mongoose.model('InventoryItem', InventoryItemSchema);
module.exports.INVENTORY_CATEGORIES = INVENTORY_CATEGORIES;
