const request = require('supertest');
const server = require('../../app');
const { productStocks, stockMovements, sales, purchases } = require('../models/index');
const { saleCustomerCreate, saleAddressCreate, purchaseForSaleStock, saleCreateCredito } = require('./helper/salesData');

/**
 * Dobles clics y peticiones simultáneas.
 *
 * Cada prueba manda la misma petición varias veces a la vez. El estado y los montos se
 * revalidan dentro de la transacción con la fila bloqueada, así que solo una debe pasar
 * y el inventario o el saldo deben cambiar una sola vez.
 *
 *   1. Recibir la misma compra dos veces → una 200, stock sumado una vez
 *   2. Regresar a Pendiente una compra recibida → rechazado, no se puede volver a recibir
 *   3. Despachar el mismo traspaso dos veces → una 200, origen descontado una vez
 *   4. Recibir el mismo traspaso dos veces → una 200, destino sumado una vez
 *   5. Recibir un traspaso con la misma línea repetida → 400
 *   6. Dos abonos a la vez que juntos exceden el saldo → uno pasa, saldo nunca negativo
 *   7. Borrar el mismo abono dos veces → una 200, saldo restaurado una vez
 *   8. Dos pagos de compra a la vez que juntos exceden el saldo → uno pasa
 *   9. Cancelar la misma venta dos veces → una 200, stock regresado una vez
 */

const api = request(server.app);
const FROM_BRANCH = 1;
const TO_BRANCH = 2;
const TIMES = 3; // peticiones simultáneas por prueba

let Token = '';
let customerId = null;
let addressId = null;
let salePurchaseId = null;

const auth = (req) => req.auth(Token, { type: 'bearer' }).set('x-branch-id', '1');

// Lanza la misma petición varias veces a la vez y devuelve los códigos de respuesta
const together = async (makeRequest, times = TIMES) => {
  const responses = await Promise.all(Array.from({ length: times }, () => makeRequest()));
  return responses;
};

const countStatus = (responses, status) => responses.filter(r => r.status === status).length;

const stockQty = async (productId, purchId, branchId) => {
  const row = await productStocks.findOne({ where: { bar_code: `${productId}-${purchId}`, branch_id: branchId } });
  return row ? Number(row.quantity) : 0;
};

const createPurchase = async (qty, extra = {}) => {
  const res = await auth(api.post('/api/purchases'))
    .send({
      supplier_id: 1,
      branch_id: FROM_BRANCH,
      purch_date: '2026-03-01',
      purch_type: 'Contado',
      payment_method: 'Efectivo',
      items: [{ product_id: 'TEST-001', qty, unit_price: 100.00, discount: 0, tax_rate: 0 }],
      ...extra
    })
    .expect(200);
  return res.body.purchase;
};

const createReceivedLot = async (qty) => {
  const purchase = await createPurchase(qty);
  await auth(api.patch(`/api/purchases/${purchase.id}/receive`)).expect(200);
  return purchase.id;
};

const createTransfer = async (purchId, qty) => {
  const res = await api
    .post('/api/transfers')
    .auth(Token, { type: 'bearer' })
    .send({
      from_branch_id: FROM_BRANCH,
      to_branch_id: TO_BRANCH,
      transfer_date: '2026-03-02',
      items: [{ product_id: 'TEST-001', purch_id: purchId, qty, unit_cost: 100.00 }]
    })
    .expect(200);
  return res.body.transfer;
};

const createCreditSale = async () => {
  const res = await auth(api.post('/api/sales'))
    .send(saleCreateCredito(customerId, addressId, salePurchaseId))
    .expect(200);
  return res.body.sale;
};

describe('[CONCURRENCIA] Dobles clics y peticiones simultáneas', () => {
  beforeAll(async () => {
    const login = await api
      .post('/api/auth/login')
      .send({ email: 'superadmin@estelaris.com', password: 'Admin123' })
      .expect(200);
    Token = login.body.sesion.token;

    const customer = await auth(api.post('/api/customers'))
      .send({ ...saleCustomerCreate, name: 'Cliente Concurrencia', email: 'cliente.concurrencia@test.com' })
      .expect(200);
    customerId = customer.body.customer.id;

    const address = await auth(api.post('/api/customer-addresses'))
      .send(saleAddressCreate(customerId))
      .expect(200);
    addressId = address.body.address.id;

    const stockPurchase = await auth(api.post('/api/purchases')).send(purchaseForSaleStock).expect(200);
    salePurchaseId = stockPurchase.body.purchase.id;
    await auth(api.patch(`/api/purchases/${salePurchaseId}/receive`)).expect(200);
  });

  describe('Compras', () => {
    test('1. Recibir la misma compra a la vez suma el inventario una sola vez', async () => {
      const purchase = await createPurchase(7);

      const responses = await together(() => auth(api.patch(`/api/purchases/${purchase.id}/receive`)));

      expect(countStatus(responses, 200)).toBe(1);
      expect(countStatus(responses, 409)).toBe(TIMES - 1);
      expect(await stockQty('TEST-001', purchase.id, FROM_BRANCH)).toBe(7);

      const movements = await stockMovements.count({
        where: { reference_type: 'purchase', reference_id: purchase.id }
      });
      expect(movements).toBe(1);
    });

    test('2. Una compra recibida no puede regresar a Pendiente ni recibirse otra vez', async () => {
      const purchase = await createPurchase(4);
      await auth(api.patch(`/api/purchases/${purchase.id}/receive`)).expect(200);

      const update = await auth(api.put(`/api/purchases/${purchase.id}`)).send({ status: 'Pendiente' });
      expect(update.status).toBe(400);

      const row = await purchases.findByPk(purchase.id);
      expect(row.status).toBe('Recibido');

      await auth(api.patch(`/api/purchases/${purchase.id}/receive`)).expect(409);
      expect(await stockQty('TEST-001', purchase.id, FROM_BRANCH)).toBe(4);
    });

    test('8. Dos pagos de compra a la vez que juntos exceden el saldo: solo pasa uno', async () => {
      const purchase = await createPurchase(10, { purch_type: 'Credito', payment_method: null });
      const due = Number(purchase.due_payment);
      const amount = Number((due * 0.6).toFixed(2));

      const responses = await together(() => auth(api.post('/api/purch-payments')).send({
        purch_id: purchase.id,
        payment_amount: amount,
        payment_date: '2026-03-03',
        payment_method: 'Efectivo'
      }));

      expect(countStatus(responses, 200)).toBe(1);

      const row = await purchases.findByPk(purchase.id);
      expect(Number(row.due_payment)).toBeCloseTo(due - amount, 2);
      expect(Number(row.due_payment)).toBeGreaterThanOrEqual(0);
    });
  });

  describe('Traspasos', () => {
    test('3. Despachar el mismo traspaso a la vez descuenta el origen una sola vez', async () => {
      const purchId = await createReceivedLot(20);
      const transfer = await createTransfer(purchId, 5);

      const responses = await together(() => api
        .patch(`/api/transfers/${transfer.id}/dispatch`)
        .auth(Token, { type: 'bearer' }));

      expect(countStatus(responses, 200)).toBe(1);
      expect(countStatus(responses, 409)).toBe(TIMES - 1);
      expect(await stockQty('TEST-001', purchId, FROM_BRANCH)).toBe(15);
    });

    test('4. Recibir el mismo traspaso a la vez suma el destino una sola vez', async () => {
      const purchId = await createReceivedLot(20);
      const transfer = await createTransfer(purchId, 6);
      await api.patch(`/api/transfers/${transfer.id}/dispatch`).auth(Token, { type: 'bearer' }).expect(200);
      const detailId = transfer.details[0].id;

      const responses = await together(() => api
        .patch(`/api/transfers/${transfer.id}/receive`)
        .auth(Token, { type: 'bearer' })
        .send({ items: [{ detail_id: detailId, qty_received: 6 }] }));

      expect(countStatus(responses, 200)).toBe(1);
      expect(countStatus(responses, 409)).toBe(TIMES - 1);
      expect(await stockQty('TEST-001', purchId, TO_BRANCH)).toBe(6);
      expect(await stockQty('TEST-001', purchId, FROM_BRANCH)).toBe(14);
    });

    test('5. Recibir un traspaso con la misma línea repetida se rechaza', async () => {
      const purchId = await createReceivedLot(20);
      const transfer = await createTransfer(purchId, 5);
      await api.patch(`/api/transfers/${transfer.id}/dispatch`).auth(Token, { type: 'bearer' }).expect(200);
      const detailId = transfer.details[0].id;

      await api
        .patch(`/api/transfers/${transfer.id}/receive`)
        .auth(Token, { type: 'bearer' })
        .send({ items: [{ detail_id: detailId, qty_received: 5 }, { detail_id: detailId, qty_received: 5 }] })
        .expect(400);

      expect(await stockQty('TEST-001', purchId, TO_BRANCH)).toBe(0);
    });
  });

  describe('Ventas y abonos', () => {
    test('6. Dos abonos a la vez que juntos exceden el saldo: solo pasa uno y el saldo no queda negativo', async () => {
      const sale = await createCreditSale();
      const due = Number(sale.due_payment);
      const amount = Number((due * 0.6).toFixed(2));

      const responses = await together(() => auth(api.post('/api/sale-payments')).send({
        sale_id: sale.id,
        payment_amount: amount,
        payment_date: '2026-03-05',
        payment_method: 'Efectivo'
      }));

      expect(countStatus(responses, 200)).toBe(1);
      expect(countStatus(responses, 422)).toBe(TIMES - 1);

      const row = await sales.findByPk(sale.id);
      expect(Number(row.due_payment)).toBeCloseTo(due - amount, 2);
      expect(Number(row.due_payment)).toBeGreaterThanOrEqual(0);
    });

    test('7. Borrar el mismo abono a la vez restaura el saldo una sola vez', async () => {
      const sale = await createCreditSale();
      const due = Number(sale.due_payment);

      const payment = await auth(api.post('/api/sale-payments')).send({
        sale_id: sale.id,
        payment_amount: 100,
        payment_date: '2026-03-05',
        payment_method: 'Efectivo'
      }).expect(200);

      const responses = await together(() => auth(api.delete(`/api/sale-payments/${payment.body.payment.id}`)));

      expect(countStatus(responses, 200)).toBe(1);

      const row = await sales.findByPk(sale.id);
      expect(Number(row.due_payment)).toBeCloseTo(due, 2);
    });

    test('9. Cancelar la misma venta a la vez regresa el stock una sola vez', async () => {
      const before = await stockQty('TEST-001', salePurchaseId, 1);
      const sale = await createCreditSale();
      const sold = sale.details.find(d => d.product_id === 'TEST-001');
      const soldQty = Number(sold.qty);
      expect(await stockQty('TEST-001', salePurchaseId, 1)).toBe(before - soldQty);

      const responses = await together(() => auth(api.put(`/api/sales/${sale.id}/cancel`)));

      expect(countStatus(responses, 200)).toBe(1);
      expect(countStatus(responses, 422)).toBe(TIMES - 1);
      expect(await stockQty('TEST-001', salePurchaseId, 1)).toBe(before);
    });
  });
});
