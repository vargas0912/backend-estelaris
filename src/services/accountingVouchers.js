const {
  accountingVouchers,
  accountingVoucherLines,
  accountingPeriods,
  accountingAccounts,
  branches,
  users,
  sequelize
} = require('../models/index');
const { Op } = require('sequelize');
const { nextFolio, reverseVoucher } = require('./accountingEngine.service');

// ─── Includes reutilizables ───────────────────────────────────────────────────

const periodAttributes = ['id', 'name', 'year', 'month', 'status'];
const branchAttributes = ['id', 'name'];
const userAttributes = ['id', 'name', 'email'];
const accountAttributes = ['id', 'code', 'name', 'type', 'nature'];

const voucherWithLinesInclude = [
  { model: accountingPeriods, as: 'period', attributes: periodAttributes },
  { model: branches, as: 'branch', attributes: branchAttributes },
  { model: users, as: 'createdBy', attributes: userAttributes },
  {
    model: accountingVoucherLines,
    as: 'lines',
    include: [{ model: accountingAccounts, as: 'account', attributes: accountAttributes }]
  }
];

const voucherListInclude = [
  { model: accountingPeriods, as: 'period', attributes: periodAttributes },
  { model: branches, as: 'branch', attributes: branchAttributes },
  { model: users, as: 'createdBy', attributes: userAttributes }
];

// ─── Auxiliares internos ─────────────────────────────────────────────────────

/**
 * Obtiene una póliza completa con todas sus relaciones por ID.
 */
const getVoucher = async (id) => {
  return accountingVouchers.findByPk(id, {
    include: voucherWithLinesInclude,
    order: [[{ model: accountingVoucherLines, as: 'lines' }, 'order', 'ASC']]
  });
};

// ─── Funciones exportadas ─────────────────────────────────────────────────────

/**
 * Lista todas las pólizas con filtros opcionales.
 */
const getAllVouchers = async (filters = {}, page = 1, limit = 20) => {
  const offset = (page - 1) * limit;
  const where = {};

  if (filters.period_id !== undefined) where.period_id = filters.period_id;
  if (filters.branch_id !== undefined) where.branch_id = filters.branch_id;
  if (filters.type !== undefined) where.type = filters.type;
  if (filters.status !== undefined) where.status = filters.status;
  if (filters.reference_type !== undefined) where.reference_type = filters.reference_type;
  if (filters.reference_id !== undefined) where.reference_id = filters.reference_id;
  if (filters.search) where.folio = { [Op.like]: `%${filters.search}%` };

  const { count, rows } = await accountingVouchers.findAndCountAll({
    where,
    include: voucherListInclude,
    order: [
      ['date', 'DESC'],
      ['folio', 'ASC']
    ],
    limit,
    offset,
    distinct: true
  });
  return { vouchers: rows, total: count };
};

/**
 * Obtiene una póliza por ID. Retorna null si no existe.
 */
const getVoucherById = async (id) => {
  return getVoucher(id);
};

/**
 * Crea una póliza nueva en estado 'borrador'.
 */
const createVoucher = async (body, userId) => {
  const {
    type,
    period_id: periodId,
    branch_id: branchId,
    date,
    description,
    reference_type: referenceType,
    reference_id: referenceId,
    lines
  } = body;

  // Validar período
  const period = await accountingPeriods.findByPk(periodId);
  if (!period) return { error: 'PERIOD_NOT_FOUND' };
  if (period.status !== 'abierto') return { error: 'PERIOD_NOT_OPEN' };

  // Validar mínimo de líneas
  if (!lines || lines.length < 2) return { error: 'MIN_TWO_LINES' };

  // Validar cuentas contables en paralelo
  const accountIds = lines.map(l => l.account_id);
  const foundAccounts = await Promise.all(
    accountIds.map(id => accountingAccounts.findByPk(id, { attributes: ['id', 'allows_movements'] }))
  );

  for (const account of foundAccounts) {
    if (!account) return { error: 'ACCOUNT_NOT_FOUND' };
    if (!account.allows_movements) return { error: 'ACCOUNT_NOT_ALLOWS_MOVEMENTS' };
  }

  const t = await sequelize.transaction();

  try {
    // Folio con el período bloqueado: dos pólizas a la vez no repiten consecutivo
    const folio = await nextFolio(periodId, t);

    const voucher = await accountingVouchers.create({
      folio,
      type,
      period_id: periodId,
      branch_id: branchId || null,
      date,
      description,
      status: 'borrador',
      reference_type: referenceType || null,
      reference_id: referenceId || null,
      created_by_user_id: userId
    }, { transaction: t });

    const lineRecords = lines.map((l, i) => ({
      voucher_id: voucher.id,
      account_id: l.account_id,
      debit: l.debit ?? 0,
      credit: l.credit ?? 0,
      description: l.description || null,
      order: l.order !== undefined ? l.order : i,
      created_at: new Date(),
      updated_at: new Date()
    }));

    await accountingVoucherLines.bulkCreate(lineRecords, { transaction: t });

    await t.commit();

    return getVoucher(voucher.id);
  } catch (error) {
    await t.rollback();
    throw error;
  }
};

/**
 * Actualiza una póliza en estado 'borrador'.
 */
const updateVoucher = async (id, body) => {
  const voucher = await accountingVouchers.findByPk(id);
  if (!voucher) return { error: 'NOT_FOUND' };
  if (voucher.status !== 'borrador') return { error: 'VOUCHER_NOT_DRAFT' };

  const {
    type,
    period_id: periodId,
    branch_id: branchId,
    date,
    description,
    reference_type: referenceType,
    reference_id: referenceId,
    lines
  } = body;

  // Validar nuevo período si cambia
  if (periodId !== undefined && periodId !== voucher.period_id) {
    const newPeriod = await accountingPeriods.findByPk(periodId);
    if (!newPeriod) return { error: 'PERIOD_NOT_FOUND' };
    if (newPeriod.status !== 'abierto') return { error: 'PERIOD_NOT_OPEN' };
  }

  // Validar líneas si vienen en el body
  if (lines !== undefined) {
    if (lines.length < 2) return { error: 'MIN_TWO_LINES' };

    const accountIds = lines.map(l => l.account_id);
    const foundAccounts = await Promise.all(
      accountIds.map(aId => accountingAccounts.findByPk(aId, { attributes: ['id', 'allows_movements'] }))
    );

    for (const account of foundAccounts) {
      if (!account) return { error: 'ACCOUNT_NOT_FOUND' };
      if (!account.allows_movements) return { error: 'ACCOUNT_NOT_ALLOWS_MOVEMENTS' };
    }
  }

  const t = await sequelize.transaction();

  try {
    // Actualizar campos presentes en el body
    const updateData = {};
    if (type !== undefined) updateData.type = type;
    if (periodId !== undefined) updateData.period_id = periodId;
    if (branchId !== undefined) updateData.branch_id = branchId;
    if (date !== undefined) updateData.date = date;
    if (description !== undefined) updateData.description = description;
    if (referenceType !== undefined) updateData.reference_type = referenceType;
    if (referenceId !== undefined) updateData.reference_id = referenceId;

    await voucher.update(updateData, { transaction: t });

    // Reemplazar líneas si vienen en el body
    if (lines !== undefined) {
      await accountingVoucherLines.destroy({ where: { voucher_id: id }, transaction: t });

      const lineRecords = lines.map((l, i) => ({
        voucher_id: id,
        account_id: l.account_id,
        debit: l.debit ?? 0,
        credit: l.credit ?? 0,
        description: l.description || null,
        order: l.order !== undefined ? l.order : i,
        created_at: new Date(),
        updated_at: new Date()
      }));

      await accountingVoucherLines.bulkCreate(lineRecords, { transaction: t });
    }

    await t.commit();

    return getVoucher(id);
  } catch (error) {
    await t.rollback();
    throw error;
  }
};

/**
 * Aplica una póliza borrador. Valida cuadre contable antes de marcarla como aplicada.
 */
const applyVoucher = async (id) => {
  const voucher = await accountingVouchers.findByPk(id, {
    include: [{ model: accountingVoucherLines, as: 'lines' }]
  });

  if (!voucher) return { error: 'NOT_FOUND' };
  if (voucher.status !== 'borrador') return { error: 'VOUCHER_NOT_DRAFT' };
  if (!voucher.lines || voucher.lines.length < 2) return { error: 'MIN_TWO_LINES' };

  // Verificar cuadre contable
  // Al centavo: comparar en enteros evita que una diferencia de 0.01 pase por redondeo
  const totalDebit = voucher.lines.reduce((s, l) => s + Math.round(parseFloat(l.debit) * 100), 0);
  const totalCredit = voucher.lines.reduce((s, l) => s + Math.round(parseFloat(l.credit) * 100), 0);
  if (totalDebit !== totalCredit) return { error: 'UNBALANCED_VOUCHER' };

  // Verificar que el período sigue abierto
  const period = await accountingPeriods.findByPk(voucher.period_id);
  if (!period || period.status !== 'abierto') return { error: 'PERIOD_NOT_OPEN' };

  const t = await sequelize.transaction();

  try {
    await voucher.update({ status: 'aplicada', applied_at: new Date() }, { transaction: t });
    await t.commit();

    return getVoucher(id);
  } catch (error) {
    await t.rollback();
    throw error;
  }
};

/**
 * Cancela una póliza.
 * - Borrador → se cancela directo.
 * - Aplicada → se cancela y se genera póliza inversa automáticamente (tipo ajuste).
 *   Los reportes cuentan la original y la reversa, así el neto queda en cero.
 *   Si el período de la póliza ya se cerró, la reversa va en el período abierto de hoy.
 */
const cancelVoucher = async (id) => {
  const voucher = await accountingVouchers.findByPk(id, { attributes: ['id', 'status'] });

  if (!voucher) return { error: 'NOT_FOUND' };
  if (voucher.status === 'cancelada') return { error: 'VOUCHER_ALREADY_CANCELLED' };

  const t = await sequelize.transaction();

  try {
    await reverseVoucher(id, t);
    await t.commit();
  } catch (error) {
    await t.rollback();
    if (error.message === 'VOUCHER_ALREADY_CANCELLED') return { error: 'VOUCHER_ALREADY_CANCELLED' };
    if (error.message === 'NO_OPEN_PERIOD_FOR_DATE') return { error: 'PERIOD_NOT_OPEN' };
    throw error;
  }

  // Retorna la póliza original (ahora cancelada)
  return getVoucher(id);
};

/**
 * Elimina (soft delete) una póliza en estado borrador.
 */
const deleteVoucher = async (id) => {
  const voucher = await accountingVouchers.findByPk(id);
  if (!voucher) return { error: 'NOT_FOUND' };
  if (voucher.status !== 'borrador') return { error: 'VOUCHER_NOT_DRAFT' };

  const t = await sequelize.transaction();

  try {
    // Eliminar líneas (paranoid: false, se eliminan físicamente)
    await accountingVoucherLines.destroy({ where: { voucher_id: id }, transaction: t });

    // Soft delete de la póliza (paranoid: true)
    await voucher.destroy({ transaction: t });

    await t.commit();

    return { deleted: true };
  } catch (error) {
    await t.rollback();
    throw error;
  }
};

module.exports = {
  getAllVouchers,
  getVoucherById,
  createVoucher,
  updateVoucher,
  applyVoucher,
  cancelVoucher,
  deleteVoucher
};
