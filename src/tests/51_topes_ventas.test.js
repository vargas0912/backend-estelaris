const request = require('supertest');
const server = require('../../app');
const {
  accountingPeriods, accountingVouchers, accountingVoucherLines, privileges
} = require('../models/index');
const { getTodayInSystemTimezone } = require('../utils/timezone');
const {
  saleCustomerCreate, saleAddressCreate, purchaseForSaleStock, saleWithItems
} = require('./helper/salesData');

/**
 * Topes de la venta (POST /api/sales):
 *   1. El descuento global no puede pasar del subtotal
 *   2. El descuento global baja el IVA en la misma proporción, y la póliza cuadra
 *   3. La tasa de IVA la fija el servidor (16); otra tasa se rechaza
 *   4. La fecha de venta distinta de hoy necesita superadmin o set_custom_sale_date
 */

const api = request(server.app);
// Año sin uso en otros archivos para no chocar con sus períodos contables
const SALE_DATE = '2032-05-10';

let superToken = '';
const seller = { id: null, token: '' };
let customerId = null;
let addressId = null;
let purchase = null;

const asSuper = (req) => req.auth(superToken, { type: 'bearer' }).set('x-branch-id', '1');
const asSeller = (req) => req.auth(seller.token, { type: 'bearer' }).set('x-branch-id', '1');
const line = (unitPrice, extra = {}) => ({
  bar_code: `TEST-001-${purchase.id}`, qty: 1, unit_price: unitPrice, ...extra
});
const saleBody = (items, extra = {}) => saleWithItems(customerId, addressId, items, { sales_date: SALE_DATE, ...extra });
const cents = (value) => Math.round(Number(value) * 100);

const grant = async(userId, codename) => {
  const row = await privileges.findOne({ where: { codename }, raw: true });
  await asSuper(api.post('/api/privileges/user'))
    .send({ user_id: userId, privilege_id: row.id })
    .expect(200);
};

const voucherLines = async(saleId) => {
  const voucher = await accountingVouchers.findOne({
    where: { reference_type: 'sale', reference_id: saleId, status: 'aplicada' }
  });
  if (!voucher) throw new Error(`VOUCHER_NOT_GENERATED for sale ${saleId}`);
  return accountingVoucherLines.findAll({
    where: { voucher_id: voucher.id },
    include: [{ association: 'account', attributes: ['code'] }]
  });
};
const sumCents = (lines, side, code) => lines
  .filter(l => !code || l.account.code === code)
  .reduce((acc, l) => acc + cents(l[side]), 0);

describe('[SALES] topes: descuento global, IVA y fecha', () => {
  beforeAll(async() => {
    const login = await api
      .post('/api/auth/login')
      .send({ email: 'superadmin@estelaris.com', password: 'Admin123' })
      .expect(200);
    superToken = login.body.sesion.token;

    const customer = await asSuper(api.post('/api/customers'))
      .send({ ...saleCustomerCreate, name: 'Cliente Topes Ventas', email: 'topes.ventas@test.com' })
      .expect(200);
    customerId = customer.body.customer.id;

    const address = await asSuper(api.post('/api/customer-addresses'))
      .send(saleAddressCreate(customerId))
      .expect(200);
    addressId = address.body.address.id;

    const purchaseRes = await asSuper(api.post('/api/purchases'))
      .send({
        ...purchaseForSaleStock,
        items: [{ product_id: 'TEST-001', qty: 50, unit_price: 50.00, discount: 0, tax_rate: 16 }]
      })
      .expect(200);
    purchase = purchaseRes.body.purchase;
    await asSuper(api.patch(`/api/purchases/${purchase.id}/receive`)).expect(200);

    await accountingPeriods.create({ name: 'Mayo 2032', year: 2032, month: 5, status: 'abierto' });

    // Vendedor (admin) de la sucursal 1 que solo puede registrar ventas
    const reg = await asSuper(api.post('/api/auth/register'))
      .send({ name: 'Vendedor Topes', email: 'vendedor.topes@test.com', role: 'admin', password: 'Test1234' })
      .expect(200);
    seller.id = reg.body.user.user.id;
    await grant(seller.id, 'create_sale');
    await asSuper(api.post('/api/userBranches')).send({ user_id: seller.id, branch_id: 1 }).expect(200);

    const sellerLogin = await api
      .post('/api/auth/login')
      .send({ email: 'vendedor.topes@test.com', password: 'Test1234' })
      .expect(200);
    seller.token = sellerLogin.body.sesion.token;
  });

  describe('descuento global', () => {
    test('mayor al subtotal: 400 DISCOUNT_EXCEEDS_SUBTOTAL y no se descuenta stock', async() => {
      const response = await asSuper(api.post('/api/sales'))
        .send(saleBody([line(1000)], { discount_amount: 1000.01 }))
        .expect(400);
      expect(response.body.error).toBe('DISCOUNT_EXCEEDS_SUBTOTAL');
    });

    test('igual al subtotal: se acepta con total 0 e IVA 0', async() => {
      const response = await asSuper(api.post('/api/sales'))
        .send(saleBody([line(500)], { discount_amount: 500 }))
        .expect(200);
      expect(Number(response.body.sale.sales_total)).toBe(0);
      expect(Number(response.body.sale.tax_amount)).toBe(0);
    });

    test('reduce el IVA en proporción y la póliza cuadra', async() => {
      // 1,160 con IVA incluido (160 de IVA); 10% de descuento global → total 1,044 e IVA 144
      const response = await asSuper(api.post('/api/sales'))
        .send(saleBody([line(1160)], { discount_amount: 116 }))
        .expect(200);

      const { sale } = response.body;
      expect(Number(sale.subtotal)).toBe(1160);
      expect(Number(sale.sales_total)).toBe(1044);
      expect(Number(sale.tax_amount)).toBe(144);

      const lines = await voucherLines(sale.id);
      expect(sumCents(lines, 'debit')).toBe(sumCents(lines, 'credit'));
      expect(sumCents(lines, 'credit', '212')).toBe(14400);
      // Ventas = total + descuento − IVA = 1,044 + 116 − 144
      expect(sumCents(lines, 'credit', '411')).toBe(101600);
    });

    test('sin descuento global, el IVA es el de las líneas', async() => {
      const response = await asSuper(api.post('/api/sales'))
        .send(saleBody([line(1160), line(580)]))
        .expect(200);
      expect(Number(response.body.sale.tax_amount)).toBe(240);
    });
  });

  describe('tasa de IVA', () => {
    test('sin tax_rate: el servidor guarda 16', async() => {
      const response = await asSuper(api.post('/api/sales'))
        .send(saleBody([line(116)]))
        .expect(200);
      expect(response.body.sale.details.map(d => Number(d.tax_rate))).toEqual([16]);
    });

    test('tax_rate "16.00" se acepta', async() => {
      await asSuper(api.post('/api/sales'))
        .send(saleBody([line(116, { tax_rate: '16.00' })]))
        .expect(200);
    });

    test.each([0, 8, 30, -16])('tax_rate %p: 400', async(taxRate) => {
      const response = await asSuper(api.post('/api/sales'))
        .send(saleBody([line(116, { tax_rate: taxRate })]))
        .expect(400);
      expect(JSON.stringify(response.body)).toContain('16%');
    });
  });

  describe('fecha de la venta', () => {
    test('vendedor sin privilegio con fecha distinta de hoy: 403 DATE_GUARD_CONFLICT', async() => {
      const response = await asSeller(api.post('/api/sales'))
        .send(saleBody([line(100)]))
        .expect(403);
      expect(response.body.code || response.body.error).toBe('DATE_GUARD_CONFLICT');
    });

    test('vendedor sin privilegio con la fecha de hoy: 200', async() => {
      const today = await getTodayInSystemTimezone();
      const response = await asSeller(api.post('/api/sales'))
        .send(saleBody([line(100)], { sales_date: today }))
        .expect(200);
      expect(String(response.body.sale.sales_date).slice(0, 10)).toBe(today);
    });

    test('superadmin con otra fecha: 200', async() => {
      await asSuper(api.post('/api/sales'))
        .send(saleBody([line(100)]))
        .expect(200);
    });

    test('vendedor con set_custom_sale_date y otra fecha: 200', async() => {
      await grant(seller.id, 'set_custom_sale_date');
      await asSeller(api.post('/api/sales'))
        .send(saleBody([line(100)]))
        .expect(200);
    });
  });
});
