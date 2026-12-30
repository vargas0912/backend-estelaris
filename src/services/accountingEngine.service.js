const db = require('../models/index');

const {
  accountingVouchers,
  accountingVoucherLines,
  accountingPeriods,
  accountingAccounts,
  sales,
  purchases,
  expenses,
  salePayments,
  purchasePayments,
  payrollPeriods,
  payrollLines,
  branches,
  users,
  pointTransactions,
  sequelize
} = db;

const { getActiveConfig } = require('./loyaltyPoints');

// El modelo expense_types usa underscore en su nombre (modelName definido así en el archivo)
// eslint-disable-next-line camelcase
const expenseTypes = db.expense_types;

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

const { Op, QueryTypes } = require('sequelize');
const logger = require('../utils/logger');
const { getTodayInSystemTimezone } = require('../utils/timezone');

// ─── Helpers internos ─────────────────────────────────────────────────────────

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

/**
 * Corre `fn` dentro de la transacción que llega o, si no llega ninguna, en una propia.
 * Así cada generador sirve igual desde un servicio (dentro de su transacción) que desde
 * el endpoint de regeneración o el script de producción.
 */
const withTransaction = async (outer, fn) => {
  if (outer) return fn(outer);

  const t = await sequelize.transaction();
  try {
    const result = await fn(t);
    await t.commit();
    return result;
  } catch (error) {
    await t.rollback();
    throw error;
  }
};

/**
 * Busca el período contable abierto que corresponde al año y mes de una fecha dada.
 * Lanza Error('NO_OPEN_PERIOD_FOR_DATE') si no existe o no está abierto.
 */
const findOpenPeriod = async (date, t) => {
  const d = new Date(date);
  const year = d.getUTCFullYear();
  // getUTCMonth() es 0-based
  const month = d.getUTCMonth() + 1;

  const period = await accountingPeriods.findOne({
    where: { year, month, status: 'abierto' },
    transaction: t
  });

  if (!period) {
    throw new Error('NO_OPEN_PERIOD_FOR_DATE');
  }

  return period;
};

/**
 * Busca una cuenta contable por código.
 * Lanza Error si no existe o no permite movimientos.
 */
const findAccount = async (code, t) => {
  const account = await accountingAccounts.findOne({ where: { code }, transaction: t });

  if (!account) {
    throw new Error(`ACCOUNT_NOT_FOUND: ${code}`);
  }

  if (!account.allows_movements) {
    throw new Error(`ACCOUNT_NOT_ALLOWS_MOVEMENTS: ${code}`);
  }

  return account;
};

/**
 * Siguiente folio del período, con el período bloqueado (SELECT ... FOR UPDATE) hasta que
 * termine la transacción. Dos cajeros a la vez esperan su turno en lugar de chocar con el
 * índice único (period_id, folio). Toma el consecutivo más alto, incluidas las borradas,
 * porque el índice único también las cuenta. La consulta del máximo también es de bloqueo
 * (FOR UPDATE): una lectura normal usaría la foto de la transacción, tomada antes de que
 * el otro cajero hiciera commit, y repetiría su folio.
 * Formato: POL-{year}-{month:02d}-{seq:03d}
 */
const nextFolio = async (periodId, t) => {
  const period = await accountingPeriods.findByPk(periodId, { transaction: t, lock: true });

  if (!period || period.status !== 'abierto') {
    throw new Error('NO_OPEN_PERIOD_FOR_DATE');
  }

  const prefix = `POL-${period.year}-${String(period.month).padStart(2, '0')}-`;
  const rows = await sequelize.query(
    `SELECT MAX(CAST(SUBSTRING(folio, :start) AS UNSIGNED)) AS max_seq
       FROM accounting_vouchers
      WHERE period_id = :periodId AND folio LIKE :pattern
        FOR UPDATE`,
    {
      replacements: { start: prefix.length + 1, periodId, pattern: `${prefix}%` },
      type: QueryTypes.SELECT,
      transaction: t
    }
  );

  const seq = (Number(rows?.[0]?.max_seq) || 0) + 1;
  return `${prefix}${String(seq).padStart(3, '0')}`;
};

/**
 * Retorna la cuenta de efectivo/banco según el método de pago.
 * '111' → Caja (efectivo)
 * '112' → Bancos (transferencia, tarjeta, etc.)
 */
const getPaymentAccount = (paymentMethod) => {
  if (!paymentMethod) return '111';

  const normalized = paymentMethod.toLowerCase();

  if (normalized === 'efectivo' || normalized === 'cash') {
    return '111';
  }

  return '112';
};

/**
 * Verifica que cargos y abonos sumen lo mismo al centavo.
 * Lanza Error('UNBALANCED_VOUCHER: ...') si no cuadra.
 */
const assertBalanced = (lines) => {
  const debitCents = lines.reduce((acc, l) => acc + Math.round(Number(l.debit || 0) * 100), 0);
  const creditCents = lines.reduce((acc, l) => acc + Math.round(Number(l.credit || 0) * 100), 0);

  if (debitCents !== creditCents) {
    throw new Error(`UNBALANCED_VOUCHER: cargos ${debitCents / 100} ≠ abonos ${creditCents / 100}`);
  }
};

/**
 * Póliza activa (la que hoy cuenta) generada para un documento. Ignora las canceladas y
 * las reversas (tipo 'ajuste'), así un documento corregido puede volver a generar la suya.
 */
const findActiveVoucher = (referenceType, referenceId, t) => accountingVouchers.findOne({
  where: {
    reference_type: referenceType,
    reference_id: referenceId,
    status: { [Op.ne]: 'cancelada' },
    type: { [Op.ne]: 'ajuste' }
  },
  transaction: t
});

/**
 * Crea una póliza con sus líneas dentro de una transacción.
 * La póliza generada automáticamente nace en estado 'aplicada', así que antes se valida
 * que cuadre.
 */
const createVoucherWithLines = async ({
  type,
  period,
  branchId,
  date,
  description,
  referenceType,
  referenceId,
  userId,
  lines
}, t) => {
  const roundedLines = lines.map(l => ({ ...l, debit: round2(l.debit), credit: round2(l.credit) }));
  assertBalanced(roundedLines);

  const folio = await nextFolio(period.id, t);

  const voucher = await accountingVouchers.create({
    folio,
    type,
    period_id: period.id,
    branch_id: branchId || null,
    date,
    description,
    status: 'aplicada',
    applied_at: new Date(),
    reference_type: referenceType || null,
    reference_id: referenceId || null,
    created_by_user_id: userId
  }, { transaction: t });

  const lineRecords = roundedLines.map((l, i) => ({
    voucher_id: voucher.id,
    account_id: l.account_id,
    debit: l.debit,
    credit: l.credit,
    description: l.description || null,
    order: i,
    created_at: new Date(),
    updated_at: new Date()
  }));

  await accountingVoucherLines.bulkCreate(lineRecords, { transaction: t });

  // Retornar la póliza completa con relaciones
  return accountingVouchers.findByPk(voucher.id, {
    include: voucherWithLinesInclude,
    order: [[{ model: accountingVoucherLines, as: 'lines' }, 'order', 'ASC']],
    transaction: t
  });
};

// ─── Generadores por tipo de documento ───────────────────────────────────────
//
// Todos aceptan { transaction }. Desde un servicio se llaman con la transacción del
// documento (vía postInTransaction), así la póliza se guarda junto con la venta, el cobro,
// etc. o no se guarda ninguno de los dos.

/**
 * Genera póliza contable a partir de una venta.
 *
 * Asientos base:
 *   Cargo  113 (Clientes)             → sale.sales_total
 *   Abono  411 (Ventas)               → sale.sales_total + sale.discount_amount − sale.tax_amount
 *   Abono  212 (IVA por Pagar)        → sale.tax_amount
 *   Cargo  412 (Descuentos s/Ventas)  → sale.discount_amount        [si > 0]
 *
 * Venta de contado (se cobra en el momento; el anticipo, si hay, tiene su propia póliza):
 *   Cargo  111 Caja | 112 Bancos       → total − anticipo − descuento por puntos
 *                                        (según sale.payment_method; sin método, Caja)
 *   Abono  113 (Clientes)              → mismo importe
 *
 * Asientos de lealtad (cuando aplican):
 *   Cargo  214 (Pasivo Puntos Lealtad) → sale.points_discount        [canje: liquida el pasivo]
 *   Abono  113 (Clientes)              → sale.points_discount        [canje: reduce la c×c]
 *   Cargo  412 (Descuentos s/Ventas)   → valor monetario de puntos   [earn: reconoce el costo]
 *   Abono  214 (Pasivo Puntos Lealtad) → valor monetario de puntos   [earn: crea el pasivo]
 */
const generateFromSale = (saleId, { transaction } = {}) => withTransaction(transaction, async (t) => {
  const existing = await findActiveVoucher('sale', saleId, t);
  if (existing) return existing;

  const sale = await sales.findByPk(saleId, { transaction: t });

  if (!sale) {
    throw new Error('NOT_FOUND');
  }

  const date = sale.sales_date;
  const period = await findOpenPeriod(date, t);

  const total = round2(sale.sales_total);
  const taxAmount = round2(sale.tax_amount);
  const discountAmount = round2(sale.discount_amount || 0);
  // Ventas neta de IVA. Derivada del total para que también cuadren las ventas
  // guardadas cuando el IVA se sumaba encima del subtotal.
  const salesRevenue = round2(total + discountAmount - taxAmount);
  const pointsDiscount = round2(sale.points_discount || 0);
  const pointsEarned = parseFloat(sale.points_earned || 0);
  const anticipo = round2(sale.anticipo_amount || 0);
  const cashCollected = sale.sales_type === 'Contado'
    ? round2(total - anticipo - pointsDiscount)
    : 0;

  // Verificar si los puntos se acreditaron en esta venta (no diferidos a pago)
  let earnedValue = 0;
  if (pointsEarned > 0) {
    const earnTx = await pointTransactions.findOne({
      where: { type: 'earn', reference_type: 'sale', reference_id: saleId },
      transaction: t
    });

    if (earnTx) {
      const loyaltyConf = await getActiveConfig(sale.branch_id);
      if (loyaltyConf) {
        earnedValue = round2(pointsEarned * parseFloat(loyaltyConf.peso_per_point));
      }
    }
  }

  // Cargar cuentas necesarias
  const needsAcc412 = discountAmount > 0 || earnedValue > 0;
  const needsAcc214 = pointsDiscount > 0 || earnedValue > 0;

  const [acc113, acc411, acc212, acc412, acc214, cashAcc] = await Promise.all([
    findAccount('113', t),
    findAccount('411', t),
    findAccount('212', t),
    needsAcc412 ? findAccount('412', t) : null,
    needsAcc214 ? findAccount('214', t) : null,
    cashCollected > 0 ? findAccount(getPaymentAccount(sale.payment_method), t) : null
  ]);

  const lines = [
    { account_id: acc113.id, debit: total, credit: 0, description: 'Clientes' },
    { account_id: acc411.id, debit: 0, credit: salesRevenue, description: 'Ventas' },
    { account_id: acc212.id, debit: 0, credit: taxAmount, description: 'IVA por Pagar' }
  ];

  if (discountAmount > 0) {
    lines.push({ account_id: acc412.id, debit: discountAmount, credit: 0, description: 'Descuentos sobre Ventas' });
  }

  if (pointsDiscount > 0) {
    lines.push({ account_id: acc214.id, debit: pointsDiscount, credit: 0, description: 'Puntos de Lealtad Canjeados' });
    lines.push({ account_id: acc113.id, debit: 0, credit: pointsDiscount, description: 'Clientes — Descuento por Puntos' });
  }

  if (earnedValue > 0) {
    lines.push({ account_id: acc412.id, debit: earnedValue, credit: 0, description: 'Costo Estimado de Puntos Otorgados' });
    lines.push({ account_id: acc214.id, debit: 0, credit: earnedValue, description: 'Pasivo por Puntos de Lealtad' });
  }

  if (cashCollected > 0) {
    lines.push({ account_id: cashAcc.id, debit: cashCollected, credit: 0, description: 'Cobro de contado' });
    lines.push({ account_id: acc113.id, debit: 0, credit: cashCollected, description: 'Clientes — Cobro de contado' });
  }

  return createVoucherWithLines({
    type: 'ingreso',
    period,
    branchId: sale.branch_id,
    date,
    description: `Venta folio ${sale.invoice || sale.id}`,
    referenceType: 'sale',
    referenceId: saleId,
    userId: sale.user_id,
    lines
  }, t);
});

/**
 * Genera póliza contable a partir de una compra.
 * Solo procede si la compra ya entró al inventario (status 'Recibido' o pagada después).
 *
 * Asientos:
 *   Cargo  115 (Inventario Mercancías) → purch_total − tax_amount   (costo neto del descuento)
 *   Cargo  114 (IVA Acreditable)       → purchase.tax_amount
 *   Abono  211 (Proveedores)           → purchase.purch_total
 */
const generateFromPurchase = (purchaseId, { transaction } = {}) => withTransaction(transaction, async (t) => {
  const existing = await findActiveVoucher('purchase', purchaseId, t);
  if (existing) return existing;

  const purchase = await purchases.findByPk(purchaseId, { transaction: t });

  if (!purchase) {
    throw new Error('NOT_FOUND');
  }

  const received = purchase.status === 'Recibido' || (purchase.received_at && purchase.status !== 'Cancelado');
  if (!received) {
    throw new Error('PURCHASE_NOT_RECEIVED');
  }

  const date = purchase.purch_date;
  const period = await findOpenPeriod(date, t);

  const [acc115, acc114, acc211] = await Promise.all([
    findAccount('115', t),
    findAccount('114', t),
    findAccount('211', t)
  ]);

  const taxAmount = round2(purchase.tax_amount);
  const purchTotal = round2(purchase.purch_total);
  // purch_total ya trae restado el descuento: el inventario entra a su costo neto
  const inventoryCost = round2(purchTotal - taxAmount);

  const lines = [
    // Cargo: Inventario de Mercancías
    { account_id: acc115.id, debit: inventoryCost, credit: 0, description: 'Inventario de Mercancías' },
    // Cargo: IVA Acreditable
    { account_id: acc114.id, debit: taxAmount, credit: 0, description: 'IVA Acreditable' },
    // Abono: Proveedores por el total
    { account_id: acc211.id, debit: 0, credit: purchTotal, description: 'Proveedores' }
  ];

  return createVoucherWithLines({
    type: 'egreso',
    period,
    branchId: purchase.branch_id,
    date,
    description: `Compra ${purchase.invoice_number || purchase.id}`,
    referenceType: 'purchase',
    referenceId: purchaseId,
    userId: purchase.user_id,
    lines
  }, t);
});

/**
 * Genera póliza contable a partir de un gasto.
 *
 * Nota: el modelo expenses no tiene tax_amount ni payment_method.
 * Se asume que el gasto ya incluye IVA en expense_amount y se registra neto.
 * La cuenta destino de abono es siempre '213' (Acreedores Diversos)
 * ya que no hay método de pago en el modelo.
 *
 * Asientos:
 *   Cargo  [expense_account_code || '614'] → expense.expense_amount
 *   Abono  '213' (Acreedores Diversos)     → expense.expense_amount
 */
const generateFromExpense = (expenseId, { transaction } = {}) => withTransaction(transaction, async (t) => {
  const existing = await findActiveVoucher('expense', expenseId, t);
  if (existing) return existing;

  const expense = await expenses.findOne({
    where: { id: expenseId },
    include: [
      { model: expenseTypes, as: 'expenseType', attributes: ['id', 'name', 'accounting_account_code'] }
    ],
    transaction: t
  });

  if (!expense) {
    throw new Error('NOT_FOUND');
  }

  const date = expense.trans_date;
  const period = await findOpenPeriod(date, t);

  // Código de cuenta del tipo de gasto, fallback a Gastos Generales (614)
  const expenseAccountCode = expense.expenseType?.accounting_account_code || '614';

  const [expenseAcc, acc213] = await Promise.all([
    findAccount(expenseAccountCode, t),
    findAccount('213', t)
  ]);

  const expenseAmount = round2(expense.expense_amount);

  const lines = [
    // Cargo: cuenta del tipo de gasto por el monto total
    { account_id: expenseAcc.id, debit: expenseAmount, credit: 0, description: expense.expenseType?.name || 'Gasto' },
    // Abono: Acreedores Diversos
    { account_id: acc213.id, debit: 0, credit: expenseAmount, description: 'Acreedores Diversos' }
  ];

  return createVoucherWithLines({
    type: 'egreso',
    period,
    branchId: expense.branch_id,
    date,
    description: `Gasto ${expense.expenseType?.name || expense.id}`,
    referenceType: 'expense',
    referenceId: expenseId,
    userId: expense.user_id,
    lines
  }, t);
});

/**
 * Genera póliza contable a partir de un cobro de venta.
 *
 * Asientos:
 *   Cargo  [111 Caja | 112 Bancos]  → payment.payment_amount
 *   Abono  113 (Clientes)           → payment.payment_amount
 *
 * Liquidación con descuento (pronto pago):
 *   Cargo  412 (Descuentos s/Ventas) → sale.settlement_discount
 *   Abono  113 (Clientes)            → sale.settlement_discount
 */
const generateFromSalePayment = (paymentId, { transaction } = {}) => withTransaction(transaction, async (t) => {
  const existing = await findActiveVoucher('sale-payment', paymentId, t);
  if (existing) return existing;

  const payment = await salePayments.findOne({
    where: { id: paymentId },
    include: [
      { model: sales, as: 'sale', attributes: ['id', 'sales_date', 'settlement_discount'] }
    ],
    transaction: t
  });

  if (!payment) {
    throw new Error('NOT_FOUND');
  }

  const date = payment.payment_date;
  const period = await findOpenPeriod(date, t);

  const settlementDiscount = payment.payment_type === 'Liquidacion'
    ? round2(payment.sale?.settlement_discount || 0)
    : 0;

  const paymentAccountCode = getPaymentAccount(payment.payment_method);
  const [paymentAcc, acc113, acc412] = await Promise.all([
    findAccount(paymentAccountCode, t),
    findAccount('113', t),
    settlementDiscount > 0 ? findAccount('412', t) : null
  ]);

  const amount = round2(payment.payment_amount);

  const lines = [
    // Cargo: cuenta de efectivo o banco
    { account_id: paymentAcc.id, debit: amount, credit: 0, description: payment.payment_method || 'Cobro' },
    // Abono: Clientes (reduce la cuenta por cobrar)
    { account_id: acc113.id, debit: 0, credit: amount, description: 'Clientes' }
  ];

  if (settlementDiscount > 0) {
    lines.push({ account_id: acc412.id, debit: settlementDiscount, credit: 0, description: 'Descuento por liquidación' });
    lines.push({ account_id: acc113.id, debit: 0, credit: settlementDiscount, description: 'Clientes — Descuento por liquidación' });
  }

  return createVoucherWithLines({
    type: 'ingreso',
    period,
    branchId: payment.branch_id || null,
    date,
    description: `Cobro venta #${payment.sale_id}`,
    referenceType: 'sale-payment',
    referenceId: paymentId,
    userId: payment.user_id,
    lines
  }, t);
});

/**
 * Genera póliza contable a partir de un pago de compra.
 *
 * Asientos:
 *   Cargo  211 (Proveedores)             → payment.payment_amount
 *   Abono  [111 Caja | 112 Bancos]       → payment.payment_amount
 */
const generateFromPurchasePayment = (paymentId, { transaction } = {}) => withTransaction(transaction, async (t) => {
  const existing = await findActiveVoucher('purch-payment', paymentId, t);
  if (existing) return existing;

  const payment = await purchasePayments.findOne({
    where: { id: paymentId },
    include: [
      { model: purchases, as: 'purchase', attributes: ['id', 'branch_id'] }
    ],
    transaction: t
  });

  if (!payment) {
    throw new Error('NOT_FOUND');
  }

  const date = payment.payment_date;
  const period = await findOpenPeriod(date, t);

  const paymentAccountCode = getPaymentAccount(payment.payment_method);
  const [acc211, paymentAcc] = await Promise.all([
    findAccount('211', t),
    findAccount(paymentAccountCode, t)
  ]);

  const amount = round2(payment.payment_amount);

  const lines = [
    // Cargo: Proveedores (reduce la cuenta por pagar)
    { account_id: acc211.id, debit: amount, credit: 0, description: 'Proveedores' },
    // Abono: cuenta de efectivo o banco
    { account_id: paymentAcc.id, debit: 0, credit: amount, description: payment.payment_method || 'Pago' }
  ];

  return createVoucherWithLines({
    type: 'egreso',
    period,
    branchId: payment.purchase?.branch_id || null,
    date,
    description: `Pago compra #${payment.purch_id}`,
    referenceType: 'purch-payment',
    referenceId: paymentId,
    userId: payment.user_id,
    lines
  }, t);
});

/**
 * Genera póliza contable a partir de un período de nómina pagado.
 *
 * Por cada línea de nómina: Cargo 611 (Sueldos y Salarios) → net_pay
 * Por cada método de pago:  Abono [111 Caja | 112 Bancos]  → subtotal agrupado
 */
const generateFromPayroll = (periodId, { transaction } = {}) => withTransaction(transaction, async (t) => {
  const existing = await findActiveVoucher('payroll-period', periodId, t);
  if (existing) return existing;

  const period = await payrollPeriods.findByPk(periodId, { transaction: t });

  if (!period) throw new Error('NOT_FOUND');

  const lines = await payrollLines.findAll({
    where: { payroll_period_id: periodId, status: 'Pagado' },
    transaction: t
  });

  if (!lines.length) return null;

  const [acc611, acc111, acc112, openPeriod] = await Promise.all([
    findAccount('611', t),
    findAccount('111', t),
    findAccount('112', t),
    findOpenPeriod(period.payment_date, t)
  ]);

  const accountingLines = [];

  let totalEfectivo = 0;
  let totalTransferencia = 0;

  for (const line of lines) {
    const net = round2(line.net_pay);
    accountingLines.push({
      account_id: acc611.id,
      debit: net,
      credit: 0,
      description: `Nómina empleado #${line.employee_id}`
    });
    if (line.payment_method === 'Efectivo') {
      totalEfectivo += net;
    } else {
      totalTransferencia += net;
    }
  }

  totalEfectivo = round2(totalEfectivo);
  totalTransferencia = round2(totalTransferencia);

  if (totalEfectivo > 0) {
    accountingLines.push({ account_id: acc111.id, debit: 0, credit: totalEfectivo, description: 'Caja' });
  }
  if (totalTransferencia > 0) {
    accountingLines.push({ account_id: acc112.id, debit: 0, credit: totalTransferencia, description: 'Bancos' });
  }

  return createVoucherWithLines({
    type: 'egreso',
    period: openPeriod,
    branchId: period.branch_id,
    date: period.payment_date,
    description: `Nómina: ${period.name}`,
    referenceType: 'payroll-period',
    referenceId: periodId,
    userId: period.user_id,
    lines: accountingLines
  }, t);
});

// ─── Cancelación y reversa ────────────────────────────────────────────────────

/**
 * Cancela una póliza dentro de una transacción.
 * - Borrador → solo cambia a 'cancelada'.
 * - Aplicada → pasa a 'cancelada' y se crea su reversa aplicada (tipo 'ajuste'). Los
 *   reportes cuentan las dos (ver utils/accountingPosted), así el neto queda en cero.
 *
 * La reversa va en el período de la póliza si sigue abierto, con la misma fecha. Si ese
 * período ya se cerró, va en el período abierto de `date` (hoy, por defecto), salvo que
 * se pida samePeriodOnly. Lanza VOUCHER_ALREADY_CANCELLED o NO_OPEN_PERIOD_FOR_DATE.
 *
 * @returns {{ voucher, reversal }} reversal es null si era borrador
 */
const reverseVoucher = async (voucherId, t, { date = null, samePeriodOnly = false } = {}) => {
  // Bloquear la póliza: dos cancelaciones a la vez no pueden crear dos reversas
  const voucher = await accountingVouchers.findByPk(voucherId, { transaction: t, lock: true });

  if (!voucher) throw new Error('NOT_FOUND');
  if (voucher.status === 'cancelada') throw new Error('VOUCHER_ALREADY_CANCELLED');

  if (voucher.status === 'borrador') {
    await voucher.update({ status: 'cancelada' }, { transaction: t });
    return { voucher, reversal: null };
  }

  const lines = await accountingVoucherLines.findAll({
    where: { voucher_id: voucher.id },
    order: [['order', 'ASC']],
    transaction: t
  });

  const originalPeriod = await accountingPeriods.findByPk(voucher.period_id, { transaction: t });
  let targetPeriod = originalPeriod;
  let reversalDate = voucher.date;

  if (!originalPeriod || originalPeriod.status !== 'abierto') {
    if (samePeriodOnly) throw new Error('NO_OPEN_PERIOD_FOR_DATE');
    reversalDate = date || await getTodayInSystemTimezone();
    targetPeriod = await findOpenPeriod(reversalDate, t);
  }

  const folio = await nextFolio(targetPeriod.id, t);

  await voucher.update({ status: 'cancelada' }, { transaction: t });

  const reversal = await accountingVouchers.create({
    folio,
    type: 'ajuste',
    period_id: targetPeriod.id,
    branch_id: voucher.branch_id,
    date: reversalDate,
    description: `Reversión de ${voucher.folio}: ${voucher.description}`.slice(0, 255),
    status: 'aplicada',
    reference_type: voucher.reference_type,
    reference_id: voucher.reference_id,
    created_by_user_id: voucher.created_by_user_id,
    applied_at: new Date()
  }, { transaction: t });

  // Líneas inversas: debit y credit intercambiados
  await accountingVoucherLines.bulkCreate(lines.map((l, i) => ({
    voucher_id: reversal.id,
    account_id: l.account_id,
    debit: l.credit,
    credit: l.debit,
    description: l.description,
    order: l.order !== undefined && l.order !== null ? l.order : i,
    created_at: new Date(),
    updated_at: new Date()
  })), { transaction: t });

  return { voucher, reversal };
};

/**
 * Revierte las pólizas activas de un documento (venta cancelada, abono borrado, etc.).
 * @returns {number} cuántas pólizas se revirtieron
 */
const reverseVouchersForReference = (referenceType, referenceId, { transaction, ...options } = {}) =>
  withTransaction(transaction, async (t) => {
    const active = await accountingVouchers.findAll({
      where: {
        reference_type: referenceType,
        reference_id: referenceId,
        status: { [Op.ne]: 'cancelada' },
        type: { [Op.ne]: 'ajuste' }
      },
      attributes: ['id'],
      transaction: t
    });

    for (const v of active) {
      await reverseVoucher(v.id, t, options);
    }

    return active.length;
  });

// ─── Póliza dentro de la transacción del documento ────────────────────────────

/**
 * Errores de contabilidad que no deben tumbar la operación del negocio. Si el mes no
 * tiene período abierto, o falta configurar una cuenta, la venta (o el cobro, el gasto…)
 * se guarda igual y la póliza queda pendiente: se registra un aviso en el log y el script
 * scripts/accounting/regenerar-polizas.js la lista y la genera cuando se abra el período.
 * Cualquier otro error (base de datos, bloqueo) sí cancela toda la operación.
 */
const TOLERATED_ERRORS = [
  'NO_OPEN_PERIOD_FOR_DATE',
  'ACCOUNT_NOT_FOUND',
  'ACCOUNT_NOT_ALLOWS_MOVEMENTS',
  'PURCHASE_NOT_RECEIVED',
  'UNBALANCED_VOUCHER',
  'VOUCHER_ALREADY_CANCELLED',
  'NOT_FOUND'
];

const isToleratedError = (error) =>
  TOLERATED_ERRORS.some(code => typeof error?.message === 'string' && error.message.startsWith(code));

/**
 * Corre `fn` en un SAVEPOINT de la transacción `t` del documento. La póliza y su folio se
 * guardan junto con el documento al hacer commit: ya no se pierden pólizas por correr
 * después del commit sin esperar.
 *
 * @param {Transaction} t      transacción del documento
 * @param {string}      label  descripción para el log, p. ej. 'venta #12'
 * @param {Function}    fn     (savepointTransaction) => Promise
 * @returns resultado de fn, o null si quedó pendiente por un error tolerado
 */
const postInTransaction = async (t, label, fn) => {
  const savepoint = await sequelize.transaction({ transaction: t });

  try {
    const result = await fn(savepoint);
    await savepoint.commit();
    return result;
  } catch (error) {
    await savepoint.rollback();

    if (!isToleratedError(error)) throw error;

    const level = error.message.startsWith('UNBALANCED_VOUCHER') ? 'error' : 'warn';
    logger[level](`[AccountingEngine] Póliza pendiente (${label}): ${error.message}`);
    return null;
  }
};

module.exports = {
  generateFromSale,
  generateFromPurchase,
  generateFromExpense,
  generateFromSalePayment,
  generateFromPurchasePayment,
  generateFromPayroll,
  reverseVoucher,
  reverseVouchersForReference,
  postInTransaction,
  nextFolio,
  findActiveVoucher,
  isToleratedError
};
