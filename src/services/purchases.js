const { purchases, purchaseDetails, purchasePayments, suppliers, branches, users, products } = require('../models/index');
const { sequelize } = require('../models/index');
const { Op } = require('sequelize');
const { updateFromPurchase, revertFromPurchase } = require('./productStocks');
const accountingEngine = require('./accountingEngine.service');
const { updatePricesFromPurchase } = require('./productPricing');
const { SORT_WHITELIST } = require('../constants/purchases');

const sanitizeSort = (sortBy, sortOrder) => ({
  safeSortBy: SORT_WHITELIST.includes(sortBy) ? sortBy : 'purch_date',
  safeSortOrder: sortOrder === 'ASC' ? 'ASC' : 'DESC'
});

const buildSortOrder = (safeSortBy, safeSortOrder) =>
  safeSortBy === 'supplier_name'
    ? [[{ model: suppliers, as: 'supplier' }, 'name', safeSortOrder]]
    : [[safeSortBy, safeSortOrder]];

const purchaseAttributes = [
  'id',
  'supplier_id',
  'branch_id',
  'user_id',
  'purch_date',
  'invoice_number',
  'purch_type',
  'payment_method',
  'status',
  'subtotal',
  'discount_amount',
  'tax_amount',
  'purch_total',
  'due_payment',
  'due_date',
  'notes',
  'received_at',
  'created_at',
  'updated_at'
];

const detailAttributes = [
  'id',
  'purch_id',
  'product_id',
  'qty',
  'unit_price',
  'discount',
  'tax_rate',
  'subtotal'
];

const supplierAttributes = ['id', 'name', 'trade_name', 'tax_id', 'payment_days'];
const branchAttributes = ['id', 'name'];
const userAttributes = ['id', 'name', 'email'];
const productAttributes = ['id', 'name'];

const detailIncludes = [
  {
    model: products,
    as: 'product',
    attributes: productAttributes
  }
];

const purchaseIncludes = [
  {
    model: suppliers,
    as: 'supplier',
    attributes: supplierAttributes
  },
  {
    model: branches,
    as: 'branch',
    attributes: branchAttributes
  },
  {
    model: users,
    as: 'user',
    attributes: userAttributes
  },
  {
    model: purchaseDetails,
    as: 'details',
    separate: true,
    attributes: detailAttributes,
    include: detailIncludes
  }
];

const getAllPurchases = async (branchId, page = 1, limit = 20) => {
  const offset = (page - 1) * limit;
  const where = branchId ? { branch_id: branchId } : {};
  const { count, rows } = await purchases.findAndCountAll({
    attributes: purchaseAttributes,
    where,
    include: purchaseIncludes,
    order: [['purch_date', 'DESC']],
    limit,
    offset
  });
  return { purchases: rows, total: count };
};

const getPurchase = async (id) => {
  const result = await purchases.findOne({
    attributes: purchaseAttributes,
    where: { id },
    include: purchaseIncludes
  });

  return result;
};

/**
 * Compras de un proveedor. branchIds limita a esas sucursales (null = sin límite).
 */
const getPurchasesBySupplier = async (supplierId, page = 1, limit = 20, branchIds = null) => {
  const offset = (page - 1) * limit;
  const where = branchIds ? { supplier_id: supplierId, branch_id: branchIds } : { supplier_id: supplierId };
  const { count, rows } = await purchases.findAndCountAll({
    attributes: purchaseAttributes,
    where,
    include: purchaseIncludes,
    order: [['purch_date', 'DESC']],
    limit,
    offset
  });
  return { purchases: rows, total: count };
};

const getPurchasesByBranch = async (branchId, page = 1, limit = 20, search = '', sortBy = 'purch_date', sortOrder = 'DESC') => {
  const offset = (page - 1) * limit;
  const { safeSortBy, safeSortOrder } = sanitizeSort(sortBy, sortOrder);
  const supplierInclude = {
    model: suppliers,
    as: 'supplier',
    attributes: supplierAttributes,
    ...(search ? { where: { name: { [Op.like]: `%${search}%` } }, required: true } : {})
  };
  const includes = [
    supplierInclude,
    { model: branches, as: 'branch', attributes: branchAttributes },
    { model: users, as: 'user', attributes: userAttributes },
    { model: purchaseDetails, as: 'details', separate: true, attributes: detailAttributes, include: detailIncludes }
  ];
  const { count, rows } = await purchases.findAndCountAll({
    attributes: purchaseAttributes,
    where: { branch_id: branchId },
    include: includes,
    order: buildSortOrder(safeSortBy, safeSortOrder),
    limit,
    offset
  });
  return { purchases: rows, total: count };
};

const createPurchase = async (body, userId) => {
  const {
    supplier_id: supplierId,
    branch_id: branchId,
    purch_date: purchDate,
    invoice_number: invoiceNumber,
    purch_type: purchType,
    payment_method: paymentMethod,
    notes,
    discount_amount: discountAmount = 0,
    items
  } = body;

  // Validar que todos los productos existen y están activos
  const productIds = items.map(i => i.product_id);
  const foundProducts = await products.findAll({
    where: { id: productIds, is_active: true },
    attributes: ['id']
  });

  if (foundProducts.length !== productIds.length) {
    return { error: 'SOME_PRODUCTS_NOT_FOUND_OR_INACTIVE' };
  }

  // Calcular due_date desde payment_days del proveedor
  const supplier = await suppliers.findByPk(supplierId, {
    attributes: ['id', 'payment_days']
  });

  let calculatedDueDate = null;
  const effectivePurchType = purchType || 'Contado';
  if (effectivePurchType === 'Credito' && supplier?.payment_days) {
    const base = new Date(purchDate);
    base.setDate(base.getDate() + supplier.payment_days);
    calculatedDueDate = base.toISOString().split('T')[0];
  }

  const transaction = await sequelize.transaction();

  try {
    // Calcular subtotales por línea
    const details = items.map(item => {
      const qty = parseFloat(item.qty);
      const unitPrice = parseFloat(item.unit_price);
      const discount = parseFloat(item.discount || 0);
      const taxRate = parseFloat(item.tax_rate !== undefined ? item.tax_rate : 16);
      const lineSubtotal = parseFloat((qty * unitPrice * (1 - discount / 100)).toFixed(2));

      return {
        product_id: item.product_id,
        qty,
        unit_price: unitPrice,
        discount,
        tax_rate: taxRate,
        subtotal: lineSubtotal
      };
    });

    // Calcular totales del encabezado
    const subtotal = parseFloat(details.reduce((acc, d) => acc + d.subtotal, 0).toFixed(2));
    const taxAmount = parseFloat(details.reduce((acc, d) => {
      return acc + parseFloat((d.subtotal * d.tax_rate / 100).toFixed(2));
    }, 0).toFixed(2));
    const purchTotal = parseFloat((subtotal + taxAmount - parseFloat(discountAmount)).toFixed(2));

    // Crear encabezado
    const purchase = await purchases.create({
      supplier_id: supplierId,
      branch_id: branchId,
      user_id: userId,
      purch_date: purchDate,
      invoice_number: invoiceNumber || null,
      purch_type: purchType || 'Contado',
      payment_method: paymentMethod || null,
      status: 'Pendiente',
      subtotal,
      discount_amount: parseFloat(discountAmount),
      tax_amount: taxAmount,
      purch_total: purchTotal,
      due_payment: purchTotal,
      due_date: calculatedDueDate,
      notes: notes || null
    }, { transaction });

    // Crear detalles
    const detailRecords = details.map(d => ({
      ...d,
      purch_id: purchase.id,
      created_at: new Date(),
      updated_at: new Date()
    }));

    await purchaseDetails.bulkCreate(detailRecords, { transaction });

    await transaction.commit();

    const result = await getPurchase(purchase.id);
    return result;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

const updatePurchase = async (id, body, userId = null) => {
  const transaction = await sequelize.transaction();

  try {
    const data = await purchases.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });

    if (!data) {
      await transaction.rollback();
      return { data: { msg: 'NOT_FOUND' } };
    }

    const error = validatePurchaseUpdate(data, body);
    if (error) {
      await transaction.rollback();
      return { error };
    }

    // Cancelar por aquí hace lo mismo que PUT /:id/cancel: inventario, pagos y póliza
    if (body.status === 'Cancelado') {
      const cancelled = await cancelLockedPurchase(data, userId, transaction);
      if (cancelled.error) {
        await transaction.rollback();
        return { error: cancelled.error };
      }
    }

    applyPurchaseUpdate(data, body);

    const result = await data.save({ transaction });
    await transaction.commit();
    return result;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

// Una compra que ya entró al inventario no puede volver a Pendiente: se podría recibir otra vez
const validatePurchaseUpdate = (data, body) => {
  if (data.status === 'Cancelado') return 'PURCHASE_ALREADY_CANCELLED';
  if (body.status === 'Pendiente' && data.status !== 'Pendiente' && data.received_at) {
    return 'PURCHASE_ALREADY_RECEIVED';
  }
  return null;
};

const applyPurchaseUpdate = (data, body) => {
  const {
    status,
    payment_method: paymentMethod,
    notes,
    due_date: dueDate,
    due_payment: duePayment,
    invoice_number: invoiceNumber
  } = body;

  data.status = status || data.status;
  data.payment_method = paymentMethod !== undefined ? paymentMethod : data.payment_method;
  data.notes = notes !== undefined ? notes : data.notes;
  data.due_date = dueDate !== undefined ? dueDate : data.due_date;
  data.due_payment = duePayment !== undefined ? duePayment : data.due_payment;
  data.invoice_number = invoiceNumber !== undefined ? invoiceNumber : data.invoice_number;
};

/**
 * Cancela una compra ya bloqueada dentro de `transaction`. Si la mercancía ya entró,
 * sale del inventario y la póliza de la compra se revierte. No se puede cancelar con
 * pagos registrados (se borran primero, y cada uno revierte su póliza) ni si parte de
 * lo recibido ya se vendió o se traspasó.
 */
const cancelLockedPurchase = async (data, userId, transaction) => {
  if (data.status === 'Cancelado') return { error: 'PURCHASE_ALREADY_CANCELLED' };

  const paymentsCount = await purchasePayments.count({ where: { purch_id: data.id }, transaction });
  if (paymentsCount > 0) return { error: 'PURCHASE_HAS_ACTIVE_PAYMENTS' };

  if (data.received_at) {
    const details = await purchaseDetails.findAll({
      where: { purch_id: data.id },
      attributes: ['product_id', 'qty'],
      transaction
    });
    const reverted = await revertFromPurchase(data.id, details, data.branch_id, userId, transaction);
    if (reverted.error) return reverted;
  }

  data.status = 'Cancelado';
  await data.save({ transaction });

  // Revertir la póliza de la compra en la misma transacción
  await accountingEngine.postInTransaction(transaction, `cancelación de la compra #${data.id}`, sp =>
    accountingEngine.reverseVouchersForReference('purchase', data.id, { transaction: sp })
  );

  return { ok: true };
};

const cancelPurchase = async (id, userId = null) => {
  const transaction = await sequelize.transaction();

  try {
    const data = await purchases.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });

    if (!data) {
      await transaction.rollback();
      return { error: 'NOT_FOUND' };
    }

    const cancelled = await cancelLockedPurchase(data, userId, transaction);
    if (cancelled.error) {
      await transaction.rollback();
      return { error: cancelled.error };
    }

    await transaction.commit();
    return data;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

const deletePurchase = async (id) => {
  const transaction = await sequelize.transaction();

  try {
    const data = await purchases.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });

    if (!data) {
      await transaction.rollback();
      return { error: 'NOT_FOUND' };
    }

    if (data.status !== 'Pendiente') {
      await transaction.rollback();
      return { error: 'PURCHASE_CANNOT_BE_DELETED' };
    }

    const result = await purchases.destroy({ where: { id }, transaction });
    await transaction.commit();
    return result;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

const receivePurchase = async (id, userId) => {
  const purchase = await purchases.findOne({
    where: { id },
    include: [
      {
        model: purchaseDetails,
        as: 'details',
        attributes: detailAttributes
      }
    ]
  });

  if (!purchase) {
    return { error: 'NOT_FOUND' };
  }

  if (purchase.status !== 'Pendiente' || purchase.received_at) {
    return { error: 'PURCHASE_CANNOT_BE_RECEIVED' };
  }

  const transaction = await sequelize.transaction();

  try {
    // Bloquear el encabezado y revalidar: dos clics a la vez no pueden sumar el inventario dos veces
    const locked = await purchases.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!locked || locked.status !== 'Pendiente' || locked.received_at) {
      await transaction.rollback();
      return { error: 'PURCHASE_CANNOT_BE_RECEIVED' };
    }

    purchase.status = 'Recibido';
    purchase.received_at = new Date().toISOString().slice(0, 10);
    await purchase.save({ transaction });

    await updateFromPurchase(id, purchase.details, purchase.branch_id, userId, transaction);

    // Póliza de la compra en la misma transacción
    await accountingEngine.postInTransaction(transaction, `recepción de la compra #${id}`, sp =>
      accountingEngine.generateFromPurchase(id, { transaction: sp })
    );

    await transaction.commit();

    const result = await getPurchase(id);

    // Fire and forget — actualiza precios de productos a partir de la compra recibida
    updatePricesFromPurchase(purchase.details).catch(err =>
      console.error('[PricingEngine] updatePricesFromPurchase failed:', err.message)
    );

    return result;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

module.exports = {
  getAllPurchases,
  getPurchase,
  getPurchasesBySupplier,
  getPurchasesByBranch,
  createPurchase,
  updatePurchase,
  cancelPurchase,
  deletePurchase,
  receivePurchase
};
