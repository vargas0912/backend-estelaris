// Permite esperar el recálculo de precios que la recepción lanza en segundo plano
jest.mock('../services/productPricing', () =>
  require('./helper/pricingEngine').trackPricing(jest.requireActual('../services/productPricing')));

const request = require('supertest');
const server = require('../../app');
const { waitForPriceRecalculation } = require('../services/productPricing');
const {
  products, productStocks, priceLists, productPrices,
  campaigns, campaignProducts, campaignProductBranches, saleDetails
} = require('../models/index');
const { saleCustomerCreate, saleAddressCreate, purchaseForSaleStock } = require('./helper/salesData');

const api = request(server.app);
const SALE_DATE = '2026-03-12';

let Token = '';
let customerId = null;
let addressId = null;
let purchaseId = null;
let listId = null;
let campaign = null;
let campaignProduct = null;

const auth = (req) => req.auth(Token, { type: 'bearer' }).set('x-branch-id', '1');
const line = (productId, unitPrice, extra = {}) => ({
  bar_code: `${productId}-${purchaseId}`, qty: 1, unit_price: unitPrice, discount: 0, tax_rate: 16, ...extra
});
const postSale = (items, extra = {}) => auth(api.post('/api/sales')).send({
  branch_id: 1,
  customer_id: customerId,
  customer_address_id: addressId,
  sales_date: SALE_DATE,
  sales_type: 'Contado',
  items,
  ...extra
});
const credit = {
  sales_type: 'Credito',
  payment_periods: 'Quincenal',
  total_days_term: 60,
  anticipo_amount: 0
};
const stockOf = async (productId) => {
  const row = await productStocks.findOne({ where: { bar_code: `${productId}-${purchaseId}`, branch_id: 1 } });
  return Number(row.quantity);
};

const newProduct = (id, barcode) => products.create({
  id,
  barcode,
  name: `Producto precio ${id}`,
  category_id: 1,
  unit_of_measure: 'piece',
  base_price: 100,
  is_active: true
});

describe('[SALES] el servidor revisa el precio de cada línea', () => {
  const previousMode = process.env.SALE_PRICE_CHECK;

  beforeAll(async () => {
    process.env.SALE_PRICE_CHECK = 'enforce';

    const login = await api
      .post('/api/auth/login')
      .send({ email: 'superadmin@estelaris.com', password: 'Admin123' })
      .expect(200);
    Token = login.body.sesion.token;

    const customer = await auth(api.post('/api/customers'))
      .send({ ...saleCustomerCreate, name: 'Cliente Precios', email: 'cliente.precios@test.com' })
      .expect(200);
    customerId = customer.body.customer.id;
    const address = await auth(api.post('/api/customer-addresses')).send(saleAddressCreate(customerId)).expect(200);
    addressId = address.body.address.id;

    await newProduct('PRC-001', '9990000000001');
    await newProduct('PRC-002', '9990000000002');
    const purchase = await auth(api.post('/api/purchases'))
      .send({
        ...purchaseForSaleStock,
        items: [
          { product_id: 'PRC-001', qty: 50, unit_price: 50, discount: 0, tax_rate: 16 },
          { product_id: 'PRC-002', qty: 50, unit_price: 50, discount: 0, tax_rate: 16 }
        ]
      })
      .expect(200);
    purchaseId = purchase.body.purchase.id;
    await auth(api.patch(`/api/purchases/${purchaseId}/receive`)).expect(200);
    // Recibir la compra recalcula los precios sin await; si ese recálculo termina
    // después de los updates de abajo, los pisa y las ventas a 200 / 260 dan 409
    await waitForPriceRecalculation();

    // Precios fijos para la prueba (recibir la compra los recalcula a partir del costo)
    await products.update({ base_price: 200, credit_price: 260 }, { where: { id: 'PRC-001' } });
    await products.update({ base_price: 100, credit_price: 130 }, { where: { id: 'PRC-002' } });

    const list = await priceLists.create({ name: 'Mayoreo precios test', discount_percent: 10 });
    listId = list.id;
    await productPrices.create({ product_id: 'PRC-001', price_list_id: listId, price: 180, min_quantity: 1 });

    // PRC-002 en campaña: 10 % general, 20 % en la sucursal 1
    const start = new Date();
    start.setDate(start.getDate() - 1);
    const end = new Date();
    end.setDate(end.getDate() + 30);
    campaign = await campaigns.create({
      name: 'Campaña precios test', is_active: true, priority: 990, start_date: start, end_date: end
    });
    campaignProduct = await campaignProducts.create({
      campaign_id: campaign.id,
      product_id: 'PRC-002',
      discount_type: 'percentage',
      discount_value: 10,
      sold_quantity: 0
    });
    await campaignProductBranches.create({
      campaign_product_id: campaignProduct.id, branch_id: 1, discount_value_override: 20
    });
  });

  afterAll(async () => {
    await campaigns.update({ is_active: false }, { where: { id: campaign.id } });
    process.env.SALE_PRICE_CHECK = previousMode;
  });

  test('contado con el precio base: se guarda la venta', async () => {
    const res = await postSale([line('PRC-001', 200)]).expect(200);
    expect(Number(res.body.sale.sales_total)).toBe(200);
  });

  test('contado con otro precio: rechaza con 409 y no toca el inventario', async () => {
    const before = await stockOf('PRC-001');
    const res = await postSale([line('PRC-001', 150)]).expect(409);
    expect(JSON.stringify(res.body)).toContain('SALE_PRICES_CHANGED');
    expect(await stockOf('PRC-001')).toBe(before);
  });

  test('contado con un descuento que no corresponde: rechaza', async () => {
    await postSale([line('PRC-001', 200, { discount: 15 })]).expect(409);
  });

  test('crédito con el precio de contado: rechaza', async () => {
    await postSale([line('PRC-001', 200)], credit).expect(409);
  });

  test('crédito con el precio de crédito: se guarda, sin lista de precios', async () => {
    const res = await postSale([line('PRC-001', 260)], { ...credit, price_list_id: listId }).expect(200);
    expect(Number(res.body.sale.sales_total)).toBe(260);
    expect(res.body.sale.price_list_id).toBeNull();
  });

  test('contado con lista: precio base y el % de la lista', async () => {
    await postSale([line('PRC-001', 200)], { price_list_id: listId }).expect(409);
    const res = await postSale([line('PRC-001', 200, { discount: 10 })], { price_list_id: listId }).expect(200);
    expect(Number(res.body.sale.sales_total)).toBe(180);
  });

  test('campaña: vale el descuento de la sucursal, no el general', async () => {
    await postSale([line('PRC-002', 100, { discount: 10, campaign_product_id: campaignProduct.id })]).expect(409);

    const res = await postSale([line('PRC-002', 100, { discount: 20 })]).expect(200);
    expect(Number(res.body.sale.sales_total)).toBe(80);

    // La campaña se registra aunque la pantalla no la haya mandado
    const detail = await saleDetails.findOne({ where: { sale_id: res.body.sale.id } });
    expect(Number(detail.discount)).toBe(20);
    await campaignProduct.reload();
    expect(Number(campaignProduct.sold_quantity)).toBe(1);
  });

  test('campaña en crédito: el descuento se aplica sobre el precio de crédito', async () => {
    const res = await postSale([line('PRC-002', 130, { discount: 20 })], credit).expect(200);
    expect(Number(res.body.sale.sales_total)).toBe(104);
  });

  test('con SALE_PRICE_CHECK=off se guarda lo que mande la pantalla, como antes', async () => {
    process.env.SALE_PRICE_CHECK = 'off';
    try {
      const res = await postSale([line('PRC-001', 150)]).expect(200);
      expect(Number(res.body.sale.sales_total)).toBe(150);
    } finally {
      process.env.SALE_PRICE_CHECK = 'enforce';
    }
  });
});
