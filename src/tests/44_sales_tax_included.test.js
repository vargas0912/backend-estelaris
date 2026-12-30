const request = require('supertest');
const server = require('../../app');
const {
  accountingPeriods, accountingVouchers, accountingVoucherLines, sales, productStocks
} = require('../models/index');
const {
  saleCustomerCreate, saleAddressCreate, purchaseForSaleStock, saleWithItems
} = require('./helper/salesData');

const api = request(server.app);
// Año sin uso en otros archivos para no chocar con sus períodos contables
const SALE_DATE = '2031-03-10';

let Token = '';
let customerId = null;
let addressId = null;
let purchase = null;

const auth = (req) => req.auth(Token, { type: 'bearer' }).set('x-branch-id', '1');
const line = (unitPrice, extra = {}) => ({
  bar_code: `TEST-001-${purchase.id}`, qty: 1, unit_price: unitPrice, ...extra
});
const postSale = (items, extra = {}) => auth(api.post('/api/sales'))
  .send(saleWithItems(customerId, addressId, items, { sales_date: SALE_DATE, ...extra }));
const credit = (anticipo) => ({
  sales_type: 'Credito',
  payment_periods: 'Quincenal',
  total_days_term: 60,
  anticipo_amount: anticipo,
  anticipo_payment_method: 'Efectivo'
});
const cents = (value) => Math.round(Number(value) * 100);

// La póliza se genera en segundo plano
const voucherLines = async (saleId) => {
  for (let attempt = 0; attempt < 50; attempt++) {
    const voucher = await accountingVouchers.findOne({
      where: { reference_type: 'sale', reference_id: saleId }
    });
    if (voucher) {
      return accountingVoucherLines.findAll({
        where: { voucher_id: voucher.id },
        include: [{ association: 'account', attributes: ['code'] }]
      });
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`VOUCHER_NOT_GENERATED for sale ${saleId}`);
};
const sumCents = (lines, side, code) => lines
  .filter(l => !code || l.account.code === code)
  .reduce((acc, l) => acc + cents(l[side]), 0);

describe('[SALES] precios con IVA incluido: pólizas y límites', () => {
  beforeAll(async () => {
    const login = await api
      .post('/api/auth/login')
      .send({ email: 'superadmin@estelaris.com', password: 'Admin123' })
      .expect(200);
    Token = login.body.sesion.token;

    const customer = await auth(api.post('/api/customers'))
      .send({ ...saleCustomerCreate, name: 'Cliente IVA Incluido', email: 'iva.incluido@test.com' })
      .expect(200);
    customerId = customer.body.customer.id;

    const address = await auth(api.post('/api/customer-addresses'))
      .send(saleAddressCreate(customerId))
      .expect(200);
    addressId = address.body.address.id;

    const purchaseRes = await auth(api.post('/api/purchases'))
      .send({
        ...purchaseForSaleStock,
        items: [{ product_id: 'TEST-001', qty: 50, unit_price: 50.00, discount: 0, tax_rate: 16 }]
      })
      .expect(200);
    purchase = purchaseRes.body.purchase;
    await auth(api.patch(`/api/purchases/${purchase.id}/receive`)).expect(200);

    await accountingPeriods.create({ name: 'Marzo 2031', year: 2031, month: 3, status: 'abierto' });
  });

  test('compras: el IVA se sigue sumando al subtotal', () => {
    expect(Number(purchase.subtotal)).toBe(2500);
    expect(Number(purchase.tax_amount)).toBe(400);
    expect(Number(purchase.purch_total)).toBe(2900);
  });

  test('póliza con centavos y descuentos: cuadra y Clientes = total', async () => {
    const response = await postSale([
      line(0.01),
      line(0.03),
      line(10.99, { qty: 3, discount: 33.33 }),
      line(99.99, { qty: 1.5 }),
      line(7.77, { discount: 12.5 })
    ], { discount_amount: 0.07 }).expect(200);

    const { sale } = response.body;
    expect(Number(sale.subtotal)).toBe(178.80);
    expect(Number(sale.sales_total)).toBe(178.73);
    // El IVA de las líneas (24.66) baja en proporción al descuento global: 24.66 × 178.73 / 178.80
    expect(Number(sale.tax_amount)).toBe(24.65);

    const lines = await voucherLines(sale.id);
    expect(sumCents(lines, 'debit', '113')).toBe(17873);
    expect(sumCents(lines, 'credit', '411')).toBe(15415);
    expect(sumCents(lines, 'credit', '212')).toBe(2465);
    // La cuenta 412 también recibe el costo de puntos si hay lealtad activa
    const discountLines = lines.filter(l => l.description === 'Descuentos sobre Ventas');
    expect(sumCents(discountLines, 'debit')).toBe(7);
    expect(sumCents(lines, 'debit')).toBe(sumCents(lines, 'credit'));
  });

  test('venta guardada con IVA sumado: la póliza cuadra y la venta no se modifica', async () => {
    const row = await sales.create({
      branch_id: 1,
      customer_id: customerId,
      customer_address_id: addressId,
      user_id: 1,
      sales_date: SALE_DATE,
      sales_type: 'Credito',
      subtotal: 1000,
      discount_amount: 100,
      tax_amount: 160,
      sales_total: 1060,
      due_payment: 1060,
      status: 'Pendiente'
    });
    const before = (await sales.findByPk(row.id)).toJSON();
    const { generateFromSale } = require('../services/accountingEngine.service');
    await generateFromSale(row.id);

    const lines = await voucherLines(row.id);
    expect(sumCents(lines, 'debit', '113')).toBe(106000);
    expect(sumCents(lines, 'credit', '411')).toBe(100000);
    expect(sumCents(lines, 'debit')).toBe(sumCents(lines, 'credit'));
    expect((await sales.findByPk(row.id)).toJSON()).toEqual(before);
  });

  test('anticipo un centavo mayor al total: 400 y no se guarda nada', async () => {
    const where = { bar_code: `TEST-001-${purchase.id}`, branch_id: 1 };
    const salesBefore = await sales.count();
    const stockBefore = (await productStocks.findOne({ where })).quantity;

    const response = await postSale([line(10000)], credit(10000.01)).expect(400);

    expect(response.body.error).toBe('ANTICIPO_EXCEEDS_TOTAL');
    expect(await sales.count()).toBe(salesBefore);
    expect((await productStocks.findOne({ where })).quantity).toBe(stockBefore);
  });

  test('abono: se rechaza un centavo de más y el saldo exacto liquida la venta', async () => {
    const response = await postSale([line(10000)], credit(2000)).expect(200);
    const saleId = response.body.sale.id;
    const pay = (amount) => auth(api.post('/api/sale-payments')).send({
      sale_id: saleId, payment_amount: amount, payment_date: SALE_DATE, payment_method: 'Efectivo'
    });

    const over = await pay(8000.01).expect(422);
    expect(over.body.error).toBe('PAYMENT_EXCEEDS_DUE');
    await pay(8000).expect(200);

    const sale = await sales.findByPk(saleId);
    expect(Number(sale.due_payment)).toBe(0);
    expect(sale.status).toBe('Pagado');
  });
});
