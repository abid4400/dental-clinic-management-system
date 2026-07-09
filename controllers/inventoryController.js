const InventoryItem = require('../models/InventoryItem');
const { INVENTORY_CATEGORIES } = require('../models/InventoryItem');
const { parsePage, buildPagination } = require('../utils/pagination');
const { logActivity } = require('../services/activityService');
const { notifyRole } = require('../services/notificationService');
const { ROLES } = require('../config/roles');

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function itemPayload(body) {
  return {
    name: (body.name || '').trim(),
    sku: (body.sku || '').trim(),
    category: INVENTORY_CATEGORIES.includes(body.category) ? body.category : 'consumables',
    quantity: Math.max(0, Number(body.quantity) || 0),
    unit: (body.unit || 'pcs').trim(),
    minQuantity: Math.max(0, Number(body.minQuantity) || 0),
    unitCost: Math.max(0, Number(body.unitCost) || 0),
    supplier: {
      name: (body.supplierName || '').trim(),
      phone: (body.supplierPhone || '').trim(),
      email: (body.supplierEmail || '').trim(),
    },
    expiryDate: body.expiryDate ? new Date(body.expiryDate) : undefined,
    notes: (body.notes || '').trim(),
  };
}

/** Alert inventory managers when an item crosses into low stock. */
function maybeNotifyLowStock(item, wasLow) {
  if (!wasLow && item.quantity <= item.minQuantity) {
    notifyRole([ROLES.ADMIN, ROLES.ASSISTANT, ROLES.RECEPTIONIST], {
      type: 'inventory-low',
      title: 'Low stock alert',
      message: `${item.name}: ${item.quantity} ${item.unit} left (minimum ${item.minQuantity})`,
      link: '/inventory?stock=low',
    });
  }
}

exports.list = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePage(req.query, 15);
    const filter = {};

    const q = (req.query.q || '').trim();
    if (q) {
      const rx = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ name: rx }, { sku: rx }, { 'supplier.name': rx }];
    }
    if (INVENTORY_CATEGORIES.includes(req.query.category)) filter.category = req.query.category;
    if (req.query.stock === 'low') filter.$expr = { $lte: ['$quantity', '$minQuantity'] };
    if (req.query.stock === 'expired') filter.expiryDate = { $lt: new Date() };

    const [items, total, lowCountAgg, valueAgg] = await Promise.all([
      InventoryItem.find(filter).sort({ name: 1 }).skip(skip).limit(limit),
      InventoryItem.countDocuments(filter),
      InventoryItem.aggregate([
        { $match: { isDeleted: { $ne: true }, $expr: { $lte: ['$quantity', '$minQuantity'] } } },
        { $count: 'n' },
      ]),
      InventoryItem.aggregate([
        { $match: { isDeleted: { $ne: true } } },
        { $group: { _id: null, value: { $sum: { $multiply: ['$quantity', '$unitCost'] } } } },
      ]),
    ]);

    res.render('inventory/index', {
      title: 'Inventory',
      items,
      categories: INVENTORY_CATEGORIES,
      lowCount: lowCountAgg[0] ? lowCountAgg[0].n : 0,
      stockValue: valueAgg[0] ? valueAgg[0].value : 0,
      filters: { q, category: req.query.category || '', stock: req.query.stock || '' },
      pagination: buildPagination(page, limit, total, req),
    });
  } catch (err) {
    next(err);
  }
};

exports.renderNew = (req, res) => {
  res.render('inventory/form', { title: 'Add Inventory Item', item: null, categories: INVENTORY_CATEGORIES });
};

exports.create = async (req, res, next) => {
  try {
    const item = await InventoryItem.create({ ...itemPayload(req.body), lastRestockedAt: new Date() });
    logActivity(req, 'inventory.created', { entityType: 'InventoryItem', entityId: item._id, description: `Added "${item.name}" to inventory` });
    maybeNotifyLowStock(item, true /* don't alert on creation */);
    req.flash('success_msg', 'Item added to inventory.');
    res.redirect('/inventory');
  } catch (err) {
    if (err.name === 'ValidationError') {
      req.flash('error_msg', err.message);
      return res.redirect('/inventory/new');
    }
    next(err);
  }
};

exports.renderEdit = async (req, res, next) => {
  try {
    const item = await InventoryItem.findById(req.params.id);
    if (!item) {
      req.flash('error_msg', 'Item not found.');
      return res.redirect('/inventory');
    }
    res.render('inventory/form', { title: `Edit ${item.name}`, item, categories: INVENTORY_CATEGORIES });
  } catch (err) {
    next(err);
  }
};

exports.update = async (req, res, next) => {
  try {
    const item = await InventoryItem.findById(req.params.id);
    if (!item) {
      req.flash('error_msg', 'Item not found.');
      return res.redirect('/inventory');
    }
    const wasLow = item.quantity <= item.minQuantity;
    Object.assign(item, itemPayload(req.body));
    await item.save();

    logActivity(req, 'inventory.updated', { entityType: 'InventoryItem', entityId: item._id, description: `Updated "${item.name}"` });
    maybeNotifyLowStock(item, wasLow);
    req.flash('success_msg', 'Item updated.');
    res.redirect('/inventory');
  } catch (err) {
    if (err.name === 'ValidationError') {
      req.flash('error_msg', err.message);
      return res.redirect(`/inventory/${req.params.id}/edit`);
    }
    next(err);
  }
};

/** POST /inventory/:id/adjust — quick +/- stock adjustments and restocking. */
exports.adjust = async (req, res, next) => {
  try {
    const item = await InventoryItem.findById(req.params.id);
    if (!item) {
      req.flash('error_msg', 'Item not found.');
      return res.redirect('/inventory');
    }

    const delta = Number(req.body.delta) || 0;
    const wasLow = item.quantity <= item.minQuantity;
    item.quantity = Math.max(0, item.quantity + delta);
    if (delta > 0) item.lastRestockedAt = new Date();
    await item.save();

    logActivity(req, delta > 0 ? 'inventory.restocked' : 'inventory.consumed', {
      entityType: 'InventoryItem',
      entityId: item._id,
      description: `${delta > 0 ? 'Restocked' : 'Deducted'} ${Math.abs(delta)} ${item.unit} of "${item.name}" (now ${item.quantity})`,
    });
    maybeNotifyLowStock(item, wasLow);
    req.flash('success_msg', `Stock ${delta > 0 ? 'increased' : 'decreased'} — ${item.name}: ${item.quantity} ${item.unit}.`);
    res.redirect(req.get('Referer') || '/inventory');
  } catch (err) {
    next(err);
  }
};

exports.remove = async (req, res, next) => {
  try {
    const item = await InventoryItem.findById(req.params.id);
    if (item) {
      await item.softDelete(req.user._id);
      logActivity(req, 'inventory.deleted', { entityType: 'InventoryItem', entityId: item._id, description: `Removed "${item.name}" from inventory` });
      req.flash('success_msg', 'Item removed.');
    }
    res.redirect('/inventory');
  } catch (err) {
    next(err);
  }
};
