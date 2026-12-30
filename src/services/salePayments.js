const { salePayments, sales, saleInstallments, users, branches } = require('../models/index');
const { sequelize } = require('../models/index');
const accountingEngine = require('./accountingEngine.service');

const paymentAttributes = [
  'id', 'sale_id', 'payment_amount', 'payment_date', 'payment_method',
  'reference_number', 'user_id', 'branch_id', 'notes', 'payment_type', 'created_at', 'updated_at'
];

const userAttributes = ['id', 'name', 'email'];

const saleAttributes = [
  'id', 'customer_id', 'branch_id', 'sales_date', 'status', 'sales_total',
  'due_payment', 'sales_type', 'settlement_discount'
];

const branchAttributes = ['id', 'name'];

const paymentIncludes = [
  { model: sales, as: 'sale', attributes: saleAttributes },
  { model: users, as: 'user', attributes: userAttributes },
  { model: branches, as: 'branch', attributes: branchAttributes }
];

/**
 * Lista de abonos. branchIds limita a los abonos cobrados en esas sucursales
 * (null = sin límite, para superadmin).
 */
const getAllPayments = async (page = 1, limit = 20, branchIds = null) => {
  const offset = (page - 1) * limit;
  const where = branchIds ? { branch_id: branchIds } : {};
  const { count, rows } = await salePayments.findAndCountAll({
    attributes: paymentAttributes,
    where,
    include: paymentIncludes,
    order: [['payment_date', 'DESC']],
    limit,
    offset,
    distinct: true
  });
  return { payments: rows, total: count };
};

const getPaymentsBySale = async (saleId, page = 1, limit = 20) => {
  const offset = (page - 1) * limit;
  const { count, rows } = await salePayments.findAndCountAll({
    attributes: paymentAttributes,
    where: { sale_id: saleId },
    include: paymentIncludes,
    order: [['payment_date', 'DESC']],
    limit,
    offset,
    distinct: true
  });
  return { payments: rows, total: count };
};

const getPayment = async (id) => {
  return salePayments.findOne({
    attributes: paymentAttributes,
    where: { id },
    include: paymentIncludes
  });
};

const applyPaymentToInstallments = async (saleId, amount, paymentDate, transaction) => {
  const pendingInstallments = await saleInstallments.findAll({
    where: { sale_id: saleId, status: 'Pendiente' },
    order: [['installment_number', 'ASC']],
    transaction,
    lock: transaction.LOCK.UPDATE
  });

  let remaining = amount;

  for (const installment of pendingInstallments) {
    if (remaining <= 0) break;

    const owed = parseFloat((parseFloat(installment.amount) - parseFloat(installment.paid_amount)).toFixed(2));
    const applied = Math.min(remaining, owed);

    installment.paid_amount = parseFloat((parseFloat(installment.paid_amount) + applied).toFixed(2));

    if (installment.paid_amount >= parseFloat(installment.amount)) {
      installment.status = 'Pagado';
      installment.paid_date = paymentDate;
    }

    await installment.save({ transaction });
    remaining = parseFloat((remaining - applied).toFixed(2));
  }
};

const revertPaymentFromInstallments = async (saleId, amount, transaction) => {
  // Revert from most recent paid installments first
  const installments = await saleInstallments.findAll({
    where: { sale_id: saleId },
    order: [['installment_number', 'DESC']],
    transaction,
    lock: transaction.LOCK.UPDATE
  });

  let remaining = amount;

  for (const installment of installments) {
    if (remaining <= 0) break;

    const paidAmount = parseFloat(installment.paid_amount);
    if (paidAmount <= 0) continue;

    const toRevert = Math.min(remaining, paidAmount);

    installment.paid_amount = parseFloat((paidAmount - toRevert).toFixed(2));

    if (installment.paid_amount < parseFloat(installment.amount)) {
      installment.status = 'Pendiente';
      installment.paid_date = null;
    }

    await installment.save({ transaction });
    remaining = parseFloat((remaining - toRevert).toFixed(2));
  }
};

const createPayment = async (body, userId, branchId) => {
  const {
    sale_id: saleId,
    payment_amount: paymentAmount,
    payment_date: paymentDate,
    payment_method: paymentMethod,
    reference_number: referenceNumber,
    notes
  } = body;

  const sale = await sales.findByPk(saleId, { attributes: saleAttributes });
  if (!sale) return { error: 'NOT_FOUND' };

  if (sale.status === 'Cancelado' || sale.status === 'Pagado') {
    return { error: 'SALE_NOT_PAYABLE' };
  }

  const amount = parseFloat(paymentAmount);
  const currentDue = parseFloat(sale.due_payment);

  if (amount > currentDue) {
    return { error: 'PAYMENT_EXCEEDS_DUE' };
  }

  const transaction = await sequelize.transaction();

  try {
    const saleForUpdate = await sales.findByPk(saleId, {
      lock: transaction.LOCK.UPDATE,
      transaction
    });

    // Revalidar con la fila bloqueada: otro abono simultáneo pudo cambiar el saldo o el estado
    if (!saleForUpdate || saleForUpdate.status === 'Cancelado' || saleForUpdate.status === 'Pagado') {
      await transaction.rollback();
      return { error: 'SALE_NOT_PAYABLE' };
    }

    if (amount > parseFloat(saleForUpdate.due_payment)) {
      await transaction.rollback();
      return { error: 'PAYMENT_EXCEEDS_DUE' };
    }

    const newDue = parseFloat((parseFloat(saleForUpdate.due_payment) - amount).toFixed(2));
    const newStatus = newDue === 0 ? 'Pagado' : saleForUpdate.status;

    const payment = await salePayments.create({
      sale_id: saleId,
      payment_amount: amount,
      payment_date: paymentDate,
      payment_method: paymentMethod,
      reference_number: referenceNumber || null,
      user_id: userId,
      branch_id: branchId,
      notes: notes || null,
      payment_type: 'Abono'
    }, { transaction });

    await saleForUpdate.update(
      { due_payment: newDue, status: newStatus },
      { transaction }
    );

    // Auto-apply to installments
    if (sale.sales_type === 'Credito') {
      await applyPaymentToInstallments(saleId, amount, paymentDate, transaction);
    }

    // Póliza del cobro en la misma transacción
    await accountingEngine.postInTransaction(transaction, `abono #${payment.id} de la venta #${saleId}`, sp =>
      accountingEngine.generateFromSalePayment(payment.id, { transaction: sp })
    );

    await transaction.commit();
    return getPayment(payment.id);
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

const deletePayment = async (id) => {
  const payment = await salePayments.findOne({
    attributes: paymentAttributes,
    where: { id },
    include: [{ model: sales, as: 'sale', attributes: saleAttributes }]
  });

  if (!payment) return { error: 'NOT_FOUND' };

  const transaction = await sequelize.transaction();

  try {
    const saleForUpdate = await sales.findByPk(payment.sale_id, {
      lock: transaction.LOCK.UPDATE,
      transaction
    });

    // Con el encabezado bloqueado, confirmar que otro clic no borró ya este pago
    const stillExists = await salePayments.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!stillExists) {
      await transaction.rollback();
      return { error: 'NOT_FOUND' };
    }

    const restoredAmount = parseFloat(payment.payment_amount);

    // Una liquidación cerró la deuda por menos de lo que se debía: el descuento también
    // vuelve al saldo y deja de figurar en la venta. Sus cuotas se cerraron a valor
    // completo, así que se reabren por el pago más el descuento.
    const isSettlement = payment.payment_type === 'Liquidacion';
    const settlementDiscount = isSettlement ? parseFloat(saleForUpdate.settlement_discount || 0) : 0;
    const restoredDue = parseFloat((restoredAmount + settlementDiscount).toFixed(2));
    const newDue = parseFloat((parseFloat(saleForUpdate.due_payment) + restoredDue).toFixed(2));

    let newStatus = saleForUpdate.status;
    if (saleForUpdate.status === 'Pagado') {
      newStatus = 'Pendiente';
    }

    await payment.destroy({ transaction });

    const saleChanges = { due_payment: newDue, status: newStatus };
    if (isSettlement) saleChanges.settlement_discount = null;
    await saleForUpdate.update(saleChanges, { transaction });

    // Revert installments
    if (saleForUpdate.sales_type === 'Credito') {
      await revertPaymentFromInstallments(payment.sale_id, restoredDue, transaction);
    }

    // Revertir la póliza del cobro en la misma transacción
    await accountingEngine.postInTransaction(transaction, `borrado del abono #${id}`, sp =>
      accountingEngine.reverseVouchersForReference('sale-payment', id, { transaction: sp })
    );

    await transaction.commit();
    return { deleted: true };
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

module.exports = {
  getAllPayments,
  getPaymentsBySale,
  getPayment,
  createPayment,
  deletePayment
};
