const request = require('supertest');
const server = require('../../app');
const {
  accountingPeriods, accountingVouchers, accountingVoucherLines,
  salePayments, saleInstallments, sales, productStocks, stockMovements
} = require('../models/index');
const { postedVoucherWhere } = require('../utils/accountingPosted');
const { saleCustomerCreate, saleAddressCreate } = require('./helper/salesData');

/**
 * Pendientes del motor contable: casos que el arreglo anterior dejó fuera.
 *
 *   1.  Venta de contado con transferencia → la póliza carga Bancos (112), no Caja
 *   2.  Venta de contado con efectivo → la póliza carga Caja (111)
 *   3.  Venta de contado sin método → sigue yendo a Caja, como antes
 *   4.  Venta a crédito → no guarda método (cada abono lleva el suyo)
 *   5.  Método de pago inválido → 400
 *   6.  Borrar una liquidación con descuento → el descuento vuelve al saldo y sale de la venta
 *   7.  Después de borrarla, un abono por todo el saldo deja Clientes en cero
 *   8.  Cancelar una compra recibida → la mercancía sale del lote y la póliza se revierte
 *   9.  Cancelar una compra con pagos → se rechaza y la póliza sigue activa
 *   10. Cancelar una compra cuya mercancía ya se vendió → se rechaza y no toca el inventario
 *   11. Cancelar con PUT status Cancelado → mismo resultado que /cancel
 *   12. Cancelar una compra que no se ha recibido → sin póliza ni inventario que tocar
 */

const api = request(server.app);

const YEAR = 2035;
const MAY = 5;
const D = (day) => `${YEAR}-05-${String(day).padStart(2, '0')}`;

let Token = '';
let customerId = null;
let addressId = null;
let stockPurchaseId = null;

const auth = (req) => req.auth(Token, { type: 'bearer' }).set('x-branch-id', '1');
const cents = (value) => Math.round(Number(value || 0) * 100);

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

const activeVoucher = (referenceType, referenceId) => accountingVouchers.findOne({
  where: { reference_type: referenceType, reference_id: referenceId, status: 'aplicada', type: ['ingreso', 'egreso', 'diario'] },
  include: [{ association: 'lines', include: [{ association: 'account', attributes: ['code'] }] }]
});

const sumBy = (lines, side, code) => lines
  .filter(l => !code || l.account.code === code)
  .reduce((acc, l) => acc + cents(l[side]), 0);

const netBy = (lines, code) => sumBy(lines, 'debit', code) - sumBy(lines, 'credit', code);

const expectAllAccountsNetZero = (lines) => {
  const codes = [...new Set(lines.map(l => l.account.code))];
  expect(codes.length).toBeGreaterThan(0);
  for (const code of codes) {
    expect({ code, net: netBy(lines, code) }).toEqual({ code, net: 0 });
  }
};

const createPurchase = async (qty = 5) => {
  const res = await auth(api.post('/api/purchases'))
    .send({
      supplier_id: 1,
      branch_id: 1,
      purch_date: D(2),
      purch_type: 'Credito',
      payment_method: 'Transferencia',
      items: [{ product_id: 'TEST-001', qty, unit_price: 100.00, discount: 0, tax_rate: 16 }]
    })
    .expect(200);
  return res.body.purchase;
};

const createReceivedPurchase = async (qty = 5) => {
  const purchase = await createPurchase(qty);
  await auth(api.patch(`/api/purchases/${purchase.id}/receive`)).expect(200);
  return purchase;
};

const lotOf = (purchaseId) => productStocks.findOne({
  where: { bar_code: `TEST-001-${purchaseId}`, branch_id: 1 }
});

const saleBody = (salesType, extra = {}) => {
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
  return body;
};

const createSale = async (salesType, extra = {}) => {
  const res = await auth(api.post('/api/sales')).send(saleBody(salesType, extra)).expect(200);
  return res.body.sale;
};

describe('[CONTABILIDAD] Pendientes del motor contable', () => {
  beforeAll(async () => {
    const login = await api
      .post('/api/auth/login')
      .send({ email: 'superadmin@estelaris.com', password: 'Admin123' })
      .expect(200);
    Token = login.body.sesion.token;

    await accountingPeriods.create({ name: 'Mayo 2035', year: YEAR, month: MAY, status: 'abierto' });

    const customer = await auth(api.post('/api/customers'))
      .send({ ...saleCustomerCreate, name: 'Cliente Pendientes Contables', email: 'pendientes.contables@test.com' })
      .expect(200);
    customerId = customer.body.customer.id;

    const address = await auth(api.post('/api/customer-addresses'))
      .send(saleAddressCreate(customerId))
      .expect(200);
    addressId = address.body.address.id;

    stockPurchaseId = (await createReceivedPurchase(40)).id;
  });

  describe('Método de pago de la venta de contado', () => {
    test('1. Con transferencia, la póliza carga Bancos y no Caja', async () => {
      const sale = await createSale('Contado', { payment_method: 'Transferencia' });
      expect(sale.payment_method).toBe('Transferencia');

      const voucher = await activeVoucher('sale', sale.id);
      const lines = voucher.lines;
      expect(sumBy(lines, 'debit')).toBe(sumBy(lines, 'credit'));
      expect(sumBy(lines, 'debit', '112')).toBe(cents(sale.sales_total));
      expect(sumBy(lines, 'debit', '111')).toBe(0);
      expect(netBy(lines, '113')).toBe(0);
    });

    test('2. Con efectivo, la póliza carga Caja', async () => {
      const sale = await createSale('Contado', { payment_method: 'Efectivo' });

      const voucher = await activeVoucher('sale', sale.id);
      expect(sumBy(voucher.lines, 'debit', '111')).toBe(cents(sale.sales_total));
      expect(sumBy(voucher.lines, 'debit', '112')).toBe(0);
    });

    test('3. Sin método, sigue yendo a Caja como antes', async () => {
      const sale = await createSale('Contado');
      expect(sale.payment_method).toBeNull();

      const voucher = await activeVoucher('sale', sale.id);
      expect(sumBy(voucher.lines, 'debit', '111')).toBe(cents(sale.sales_total));
    });

    test('4. Una venta a crédito no guarda método', async () => {
      const sale = await createSale('Credito', { payment_method: 'Tarjeta' });
      expect(sale.payment_method).toBeNull();
    });

    test('5. Un método inválido se rechaza con 400', async () => {
      await auth(api.post('/api/sales'))
        .send(saleBody('Contado', { payment_method: 'Cheque' }))
        .expect(400);
    });
  });

  describe('Borrar una liquidación', () => {
    let sale = null;

    test('6. El descuento vuelve al saldo, sale de la venta y las cuotas se reabren', async () => {
      sale = await createSale('Credito');
      const due = Number(sale.due_payment);
      const settlementAmount = Number((due - 100).toFixed(2));

      await auth(api.put(`/api/sales/${sale.id}/settle`))
        .send({ settlement_amount: settlementAmount, payment_date: D(6), payment_method: 'Transferencia' })
        .expect(200);

      const settled = await sales.findByPk(sale.id);
      expect(Number(settled.settlement_discount)).toBe(100);
      expect(settled.status).toBe('Pagado');

      const payment = await salePayments.findOne({ where: { sale_id: sale.id, payment_type: 'Liquidacion' } });
      await auth(api.delete(`/api/sale-payments/${payment.id}`)).expect(200);

      const restored = await sales.findByPk(sale.id);
      expect(cents(restored.due_payment)).toBe(cents(due));
      expect(restored.settlement_discount).toBeNull();
      expect(restored.status).toBe('Pendiente');

      const installments = await saleInstallments.findAll({ where: { sale_id: sale.id } });
      expect(installments.length).toBeGreaterThan(0);
      for (const inst of installments) {
        expect(inst.status).toBe('Pendiente');
        expect(cents(inst.paid_amount)).toBe(0);
      }

      // La póliza de la liquidación (cobro + descuento) queda en cero
      expect(await activeVoucher('sale-payment', payment.id)).toBeNull();
      expectAllAccountsNetZero(await postedLines('sale-payment', payment.id));
    });

    test('7. Un abono por todo el saldo deja Clientes en cero', async () => {
      const current = await sales.findByPk(sale.id);
      const payRes = await auth(api.post('/api/sale-payments'))
        .send({ sale_id: sale.id, payment_amount: Number(current.due_payment), payment_date: D(7), payment_method: 'Efectivo' })
        .expect(200);

      const saleLines = await postedLines('sale', sale.id);
      const paymentLines = await postedLines('sale-payment', payRes.body.payment.id);
      expect(netBy(saleLines, '113') + netBy(paymentLines, '113')).toBe(0);

      const paid = await sales.findByPk(sale.id);
      expect(paid.status).toBe('Pagado');
      expect(cents(paid.due_payment)).toBe(0);
    });
  });

  describe('Cancelar una compra', () => {
    test('8. Recibida y sin pagos: la mercancía sale del lote y la póliza se revierte', async () => {
      const purchase = await createReceivedPurchase(5);
      expect(Number((await lotOf(purchase.id)).quantity)).toBe(5);
      expect(await activeVoucher('purchase', purchase.id)).not.toBeNull();

      const res = await auth(api.put(`/api/purchases/${purchase.id}/cancel`)).expect(200);
      expect(res.body.purchase.status).toBe('Cancelado');

      expect(Number((await lotOf(purchase.id)).quantity)).toBe(0);
      const movement = await stockMovements.findOne({
        where: { reference_type: 'reversal', reference_id: purchase.id }
      });
      expect(Number(movement.qty_change)).toBe(-5);

      expect(await activeVoucher('purchase', purchase.id)).toBeNull();
      expectAllAccountsNetZero(await postedLines('purchase', purchase.id));
    });

    test('9. Con pagos registrados: se rechaza y la póliza sigue activa', async () => {
      const purchase = await createReceivedPurchase(2);
      await auth(api.post('/api/purch-payments'))
        .send({ purch_id: purchase.id, payment_amount: 50, payment_date: D(8), payment_method: 'Efectivo' })
        .expect(200);

      const res = await auth(api.put(`/api/purchases/${purchase.id}/cancel`)).expect(400);
      expect(JSON.stringify(res.body)).toContain('PURCHASE_HAS_ACTIVE_PAYMENTS');

      expect(await activeVoucher('purchase', purchase.id)).not.toBeNull();
      expect(Number((await lotOf(purchase.id)).quantity)).toBe(2);
    });

    test('10. Si parte de la mercancía ya se vendió: se rechaza y no toca el inventario', async () => {
      const purchase = await createReceivedPurchase(3);
      await auth(api.post('/api/sales'))
        .send(saleBody('Contado', {
          items: [{ bar_code: `TEST-001-${purchase.id}`, qty: 1, unit_price: 1160.00, discount: 0, tax_rate: 16 }]
        }))
        .expect(200);

      const res = await auth(api.put(`/api/purchases/${purchase.id}/cancel`)).expect(400);
      expect(JSON.stringify(res.body)).toContain('PURCHASE_STOCK_ALREADY_USED');

      expect(Number((await lotOf(purchase.id)).quantity)).toBe(2);
      expect(await activeVoucher('purchase', purchase.id)).not.toBeNull();
    });

    test('11. Cancelar con PUT status Cancelado hace lo mismo que /cancel', async () => {
      const purchase = await createReceivedPurchase(4);

      const res = await auth(api.put(`/api/purchases/${purchase.id}`))
        .send({ status: 'Cancelado' })
        .expect(200);
      expect(res.body.purchase.status).toBe('Cancelado');

      expect(Number((await lotOf(purchase.id)).quantity)).toBe(0);
      expect(await activeVoucher('purchase', purchase.id)).toBeNull();
      expectAllAccountsNetZero(await postedLines('purchase', purchase.id));
    });

    test('12. Sin recibir: se cancela sin póliza ni inventario que tocar', async () => {
      const purchase = await createPurchase(6);

      const res = await auth(api.put(`/api/purchases/${purchase.id}/cancel`)).expect(200);
      expect(res.body.purchase.status).toBe('Cancelado');

      expect(await lotOf(purchase.id)).toBeNull();
      expect(await postedLines('purchase', purchase.id)).toEqual([]);
    });
  });
});
