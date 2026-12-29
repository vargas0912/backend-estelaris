const request = require('supertest');
const server = require('../../app');
const {
  accountingPeriods, accountingVouchers, accountingVoucherLines, expenses, salePayments
} = require('../models/index');
const { postedVoucherWhere } = require('../utils/accountingPosted');
const { saleCustomerCreate, saleAddressCreate } = require('./helper/salesData');

/**
 * Motor contable: pólizas automáticas que cuadran y se revierten bien.
 *
 * Las pólizas ahora se guardan en la misma transacción que el documento, así que existen
 * en cuanto la API responde (ya no hay que esperar).
 *
 *   1.  Compra con descuento → la póliza cuadra; el inventario entra a costo neto
 *   2.  Venta de contado → Caja recibe el total y Clientes queda en cero
 *   3.  Cancelar una póliza aplicada → el neto de cada cuenta queda en cero
 *   4.  Cancelar dos veces la misma póliza a la vez → una sola reversa
 *   5.  Eliminar una venta de contado → su póliza se revierte
 *   6.  Cancelar una venta a crédito → su póliza se revierte
 *   7.  Borrar un abono → la póliza del cobro se revierte
 *   8.  Liquidación con descuento → el descuento va a 412 y Clientes queda en cero
 *   9.  Borrar un pago de compra → su póliza se revierte
 *   10. Editar el monto de un gasto → se revierte la póliza anterior y se genera la nueva
 *   11. Borrar un gasto → su póliza se revierte
 *   12. Cinco gastos a la vez → cinco pólizas con folios distintos
 *   13. Gasto en un mes sin período abierto → se guarda; la póliza queda pendiente
 *   14. Balanza del mes → cargos igual a abonos
 *   15. Balance general del mes siguiente → arrastra los saldos y cuadra con el resultado
 */

const api = request(server.app);

const YEAR = 2033;
const MAY = 5;
const JUNE = 6;
const D = (day) => `${YEAR}-05-${String(day).padStart(2, '0')}`;

let Token = '';
let customerId = null;
let addressId = null;
let stockPurchaseId = null;
let mayPeriodId = null;
let junePeriodId = null;

const auth = (req) => req.auth(Token, { type: 'bearer' }).set('x-branch-id', '1');
const cents = (value) => Math.round(Number(value || 0) * 100);

// Líneas de las pólizas que cuentan en reportes (aplicadas + canceladas con su reversa)
const postedLines = async (referenceType, referenceId) => {
  const vouchers = await accountingVouchers.findAll({
    where: { reference_type: referenceType, reference_id: referenceId, ...postedVoucherWhere() },
    attributes: ['id']
  });
  if (!vouchers.length) return [];
  return accountingVoucherLines.findAll({
    where: { voucher_id: vouchers.map(v => v.id) },
    include: [{ association: 'account', attributes: ['code'] }]
  });
};

// Póliza activa del documento (la que hoy cuenta, sin canceladas ni reversas)
const activeVoucher = (referenceType, referenceId) => accountingVouchers.findOne({
  where: { reference_type: referenceType, reference_id: referenceId, status: 'aplicada', type: ['ingreso', 'egreso', 'diario'] },
  include: [{ association: 'lines', include: [{ association: 'account', attributes: ['code'] }] }]
});

const sumBy = (lines, side, code) => lines
  .filter(l => !code || l.account.code === code)
  .reduce((acc, l) => acc + cents(l[side]), 0);

const netBy = (lines, code) => sumBy(lines, 'debit', code) - sumBy(lines, 'credit', code);

// Todas las cuentas de un documento quedan en cero
const expectAllAccountsNetZero = (lines) => {
  const codes = [...new Set(lines.map(l => l.account.code))];
  expect(codes.length).toBeGreaterThan(0);
  for (const code of codes) {
    expect({ code, net: netBy(lines, code) }).toEqual({ code, net: 0 });
  }
};

const createReceivedPurchase = async (extra = {}) => {
  const res = await auth(api.post('/api/purchases'))
    .send({
      supplier_id: 1,
      branch_id: 1,
      purch_date: D(2),
      purch_type: 'Credito',
      payment_method: 'Transferencia',
      items: [{ product_id: 'TEST-001', qty: 40, unit_price: 100.00, discount: 0, tax_rate: 16 }],
      ...extra
    })
    .expect(200);
  const purchase = res.body.purchase;
  await auth(api.patch(`/api/purchases/${purchase.id}/receive`)).expect(200);
  return purchase;
};

const createSale = async (salesType, extra = {}) => {
  const body = {
    branch_id: 1,
    customer_id: customerId,
    customer_address_id: addressId,
    employee_id: 1,
    sales_date: D(3),
    sales_type: salesType,
    items: [{ bar_code: `TEST-001-${stockPurchaseId}`, qty: 1, unit_price: 1160.00, discount: 0, tax_rate: 16 }],
    ...extra
  };
  if (salesType === 'Credito') {
    body.payment_periods = body.payment_periods || 'Quincenal';
    body.total_days_term = body.total_days_term || 60;
  }
  const res = await auth(api.post('/api/sales')).send(body).expect(200);
  return res.body.sale;
};

const createExpense = async (amount, transDate = D(4)) => {
  const res = await auth(api.post('/api/expenses'))
    .send({ expense_type_id: 1, trans_date: transDate, expense_amount: String(amount) })
    .expect(200);
  return res.body.expense;
};

describe('[CONTABILIDAD] Motor contable: cuadre y reversas', () => {
  beforeAll(async () => {
    const login = await api
      .post('/api/auth/login')
      .send({ email: 'superadmin@estelaris.com', password: 'Admin123' })
      .expect(200);
    Token = login.body.sesion.token;

    const may = await accountingPeriods.create({ name: 'Mayo 2033', year: YEAR, month: MAY, status: 'abierto' });
    const june = await accountingPeriods.create({ name: 'Junio 2033', year: YEAR, month: JUNE, status: 'abierto' });
    mayPeriodId = may.id;
    junePeriodId = june.id;

    const customer = await auth(api.post('/api/customers'))
      .send({ ...saleCustomerCreate, name: 'Cliente Motor Contable', email: 'motor.contable@test.com' })
      .expect(200);
    customerId = customer.body.customer.id;

    const address = await auth(api.post('/api/customer-addresses'))
      .send(saleAddressCreate(customerId))
      .expect(200);
    addressId = address.body.address.id;

    stockPurchaseId = (await createReceivedPurchase()).id;
  });

  test('1. Compra con descuento: la póliza cuadra y el inventario entra a costo neto', async () => {
    const purchase = await createReceivedPurchase({
      items: [{ product_id: 'TEST-001', qty: 10, unit_price: 100.00, discount: 0, tax_rate: 16 }],
      discount_amount: 50
    });
    expect(Number(purchase.purch_total)).toBe(1110); // 1000 + 160 − 50

    const voucher = await activeVoucher('purchase', purchase.id);
    expect(voucher).not.toBeNull();
    const lines = voucher.lines;
    expect(sumBy(lines, 'debit')).toBe(sumBy(lines, 'credit'));
    expect(sumBy(lines, 'debit', '115')).toBe(95000); // 1110 − 160
    expect(sumBy(lines, 'debit', '114')).toBe(16000);
    expect(sumBy(lines, 'credit', '211')).toBe(111000);
  });

  test('2. Venta de contado: Caja recibe el total y Clientes queda en cero', async () => {
    const sale = await createSale('Contado');

    const voucher = await activeVoucher('sale', sale.id);
    expect(voucher).not.toBeNull();
    const lines = voucher.lines;
    expect(sumBy(lines, 'debit')).toBe(sumBy(lines, 'credit'));
    expect(sumBy(lines, 'debit', '111')).toBe(cents(sale.sales_total));
    expect(netBy(lines, '113')).toBe(0);
    expect(sumBy(lines, 'credit', '411') + sumBy(lines, 'credit', '212')).toBe(cents(sale.sales_total));
  });

  test('3. Cancelar una póliza aplicada deja el neto de cada cuenta en cero', async () => {
    const expense = await createExpense(321.45);
    const voucher = await activeVoucher('expense', expense.id);
    expect(voucher).not.toBeNull();

    const res = await auth(api.put(`/api/accounting/vouchers/${voucher.id}/cancel`)).expect(200);
    expect(res.body.voucher.status).toBe('cancelada');

    const lines = await postedLines('expense', expense.id);
    expect(lines.length).toBe(4); // original + reversa
    expectAllAccountsNetZero(lines);
  });

  test('4. Cancelar la misma póliza dos veces a la vez crea una sola reversa', async () => {
    const expense = await createExpense(99.99);
    const voucher = await activeVoucher('expense', expense.id);

    const responses = await Promise.all([1, 2, 3].map(() =>
      auth(api.put(`/api/accounting/vouchers/${voucher.id}/cancel`))
    ));
    expect(responses.filter(r => r.status === 200).length).toBe(1);

    const reversals = await accountingVouchers.count({
      where: { reference_type: 'expense', reference_id: expense.id, type: 'ajuste' }
    });
    expect(reversals).toBe(1);
    expectAllAccountsNetZero(await postedLines('expense', expense.id));
  });

  test('5. Eliminar una venta de contado revierte su póliza', async () => {
    const sale = await createSale('Contado');
    expect(await activeVoucher('sale', sale.id)).not.toBeNull();

    await auth(api.delete(`/api/sales/${sale.id}`)).expect(200);

    expect(await activeVoucher('sale', sale.id)).toBeNull();
    expectAllAccountsNetZero(await postedLines('sale', sale.id));
  });

  test('6. Cancelar una venta a crédito revierte su póliza', async () => {
    const sale = await createSale('Credito');
    const voucher = await activeVoucher('sale', sale.id);
    expect(netBy(voucher.lines, '113')).toBe(cents(sale.sales_total));

    await auth(api.put(`/api/sales/${sale.id}/cancel`)).expect(200);

    expect(await activeVoucher('sale', sale.id)).toBeNull();
    expectAllAccountsNetZero(await postedLines('sale', sale.id));
  });

  test('7. Borrar un abono revierte la póliza del cobro', async () => {
    const sale = await createSale('Credito');
    const payRes = await auth(api.post('/api/sale-payments'))
      .send({ sale_id: sale.id, payment_amount: 200, payment_date: D(5), payment_method: 'Efectivo' })
      .expect(200);
    const paymentId = payRes.body.payment.id;

    const voucher = await activeVoucher('sale-payment', paymentId);
    expect(sumBy(voucher.lines, 'debit', '111')).toBe(20000);
    expect(sumBy(voucher.lines, 'credit', '113')).toBe(20000);

    await auth(api.delete(`/api/sale-payments/${paymentId}`)).expect(200);

    expect(await activeVoucher('sale-payment', paymentId)).toBeNull();
    expectAllAccountsNetZero(await postedLines('sale-payment', paymentId));
  });

  test('8. Liquidación con descuento: el descuento va a 412 y Clientes queda en cero', async () => {
    const sale = await createSale('Credito');
    const due = Number(sale.due_payment);
    const settlementAmount = Number((due - 100).toFixed(2));

    await auth(api.put(`/api/sales/${sale.id}/settle`))
      .send({ settlement_amount: settlementAmount, payment_date: D(6), payment_method: 'Transferencia' })
      .expect(200);

    const payment = await salePayments.findOne({
      where: { sale_id: sale.id, payment_type: 'Liquidacion' }
    });
    const voucher = await activeVoucher('sale-payment', payment.id);
    const lines = voucher.lines;
    expect(sumBy(lines, 'debit')).toBe(sumBy(lines, 'credit'));
    expect(sumBy(lines, 'debit', '112')).toBe(cents(settlementAmount));
    expect(sumBy(lines, 'debit', '412')).toBe(10000);

    // Venta + liquidación: Clientes queda saldado
    const saleLines = await postedLines('sale', sale.id);
    expect(netBy(saleLines, '113') + netBy(lines, '113')).toBe(0);
  });

  test('9. Borrar un pago de compra revierte su póliza', async () => {
    const purchase = await createReceivedPurchase({
      items: [{ product_id: 'TEST-001', qty: 1, unit_price: 100.00, discount: 0, tax_rate: 16 }]
    });
    const payRes = await auth(api.post('/api/purch-payments'))
      .send({ purch_id: purchase.id, payment_amount: 50, payment_date: D(7), payment_method: 'Efectivo' })
      .expect(200);
    const paymentId = payRes.body.payment.id;

    expect(await activeVoucher('purch-payment', paymentId)).not.toBeNull();

    await auth(api.delete(`/api/purch-payments/${paymentId}`)).expect(200);

    expect(await activeVoucher('purch-payment', paymentId)).toBeNull();
    expectAllAccountsNetZero(await postedLines('purch-payment', paymentId));
  });

  test('10. Editar el monto de un gasto revierte la póliza anterior y genera la nueva', async () => {
    const expense = await createExpense(400);

    await auth(api.put(`/api/expenses/${expense.id}`))
      .send({ expense_amount: '450.00' })
      .expect(200);

    const voucher = await activeVoucher('expense', expense.id);
    expect(sumBy(voucher.lines, 'debit')).toBe(45000);

    const lines = await postedLines('expense', expense.id);
    expect(sumBy(lines, 'debit') - sumBy(lines, 'credit')).toBe(0);
    expect(sumBy(lines, 'credit', '213') - sumBy(lines, 'debit', '213')).toBe(45000);
  });

  test('11. Borrar un gasto revierte su póliza', async () => {
    const expense = await createExpense(75);

    await auth(api.delete(`/api/expenses/${expense.id}`)).expect(200);

    expect(await activeVoucher('expense', expense.id)).toBeNull();
    expectAllAccountsNetZero(await postedLines('expense', expense.id));
  });

  test('12. Cinco gastos a la vez generan cinco pólizas con folios distintos', async () => {
    const created = await Promise.all([1, 2, 3, 4, 5].map(i => createExpense(10 + i)));

    const vouchers = await accountingVouchers.findAll({
      where: { reference_type: 'expense', reference_id: created.map(e => e.id) }
    });
    expect(vouchers.length).toBe(5);
    expect(new Set(vouchers.map(v => v.folio)).size).toBe(5);
  });

  test('13. Gasto en un mes sin período abierto: se guarda y la póliza queda pendiente', async () => {
    const expense = await createExpense(60, '2034-01-10');

    expect(await expenses.findByPk(expense.id)).not.toBeNull();
    expect(await activeVoucher('expense', expense.id)).toBeNull();
  });

  test('14. Balanza de mayo: cargos igual a abonos', async () => {
    const res = await auth(api.get(`/api/accounting/reports/trial-balance?period_id=${mayPeriodId}`)).expect(200);

    expect(cents(res.body.total_debit)).toBe(cents(res.body.total_credit));
    expect(res.body.balanced).toBe(true);
  });

  test('15. Balance general de junio arrastra los saldos de mayo y cuadra', async () => {
    const mayRes = await auth(api.get(`/api/accounting/reports/balance-sheet?period_id=${mayPeriodId}`)).expect(200);
    const juneRes = await auth(api.get(`/api/accounting/reports/balance-sheet?period_id=${junePeriodId}`)).expect(200);

    const cajaMay = mayRes.body.activo.accounts.find(a => a.code === '111');
    const cajaJune = juneRes.body.activo.accounts.find(a => a.code === '111');
    expect(cajaMay).toBeDefined();
    expect(cajaJune).toBeDefined();
    // Junio no tiene movimientos propios: arrastra el saldo de mayo
    expect(cents(cajaJune.balance)).toBe(cents(cajaMay.balance));

    expect(juneRes.body).toHaveProperty('resultado_ejercicio');
    expect(juneRes.body.balanced).toBe(true);
    expect(mayRes.body.balanced).toBe(true);
  });
});
