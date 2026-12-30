const {
  customers, customerAddresses, branches, productStocks, products, sequelize
} = require('../../models/index');
const { createSale } = require('../../services/sales');
const { getActiveConfig, getOrCreateCustomerPoints, validateRedeem } = require('../../services/loyaltyPoints');

jest.mock('../../models/index', () => ({
  sales: { create: jest.fn() },
  saleDetails: { bulkCreate: jest.fn() },
  saleInstallments: { bulkCreate: jest.fn(), destroy: jest.fn() },
  salePayments: { create: jest.fn(), count: jest.fn() },
  saleDeliveries: {},
  customers: { findByPk: jest.fn() },
  customerAddresses: { findOne: jest.fn() },
  employees: { findByPk: jest.fn() },
  branches: { findByPk: jest.fn() },
  users: {},
  products: { findAll: jest.fn() },
  productStocks: { findAll: jest.fn(), findOne: jest.fn() },
  stockMovements: { create: jest.fn() },
  sequelize: { transaction: jest.fn() }
}));

jest.mock('../../services/accountingEngine.service', () => ({
  generateFromSale: jest.fn().mockResolvedValue(null),
  generateFromSalePayment: jest.fn().mockResolvedValue(null),
  reverseVouchersForReference: jest.fn().mockResolvedValue(0),
  postInTransaction: jest.fn((t, label, fn) => fn(t))
}));

jest.mock('../../services/salePricing', () => ({
  computeSaleLinePrices: jest.fn(),
  linePriceMatches: jest.fn(),
  salePriceCheckMode: jest.fn(() => 'off')
}));

jest.mock('../../services/loyaltyPoints', () => ({
  getActiveConfig: jest.fn(),
  getOrCreateCustomerPoints: jest.fn(),
  calculateEarnedPoints: jest.fn(() => 0),
  validateRedeem: jest.fn(),
  redeemPoints: jest.fn(),
  earnPoints: jest.fn(),
  voidRedeemPoints: jest.fn(),
  voidEarnPoints: jest.fn()
}));

const transaction = { rollback: jest.fn(), commit: jest.fn(), LOCK: { UPDATE: 'UPDATE' } };

const body = (extra = {}) => ({
  branch_id: 1,
  customer_id: 1,
  customer_address_id: 1,
  sales_date: '2026-12-30',
  sales_type: 'Credito',
  payment_periods: 'Mensual',
  total_days_term: 90,
  items: [{ bar_code: '1-1', qty: 1, unit_price: 1000 }],
  ...extra
});

describe('Sales Service - topes de createSale (unit)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    customers.findByPk.mockResolvedValue({ id: 1 });
    customerAddresses.findOne.mockResolvedValue({ id: 1 });
    branches.findByPk.mockResolvedValue({ id: 1, ticket_prefix: 'T' });
    productStocks.findAll.mockResolvedValue([{ bar_code: '1-1', product_id: 1, purch_id: 1 }]);
    products.findAll.mockResolvedValue([{ id: 1 }]);
    sequelize.transaction.mockResolvedValue(transaction);
    getActiveConfig.mockResolvedValue(null);
  });

  test('descuento global mayor al subtotal: DISCOUNT_EXCEEDS_SUBTOTAL y rollback', async() => {
    const result = await createSale(body({ discount_amount: '1000.01' }), 1);

    expect(result).toEqual({ error: 'DISCOUNT_EXCEEDS_SUBTOTAL' });
    expect(transaction.rollback).toHaveBeenCalled();
    expect(productStocks.findOne).not.toHaveBeenCalled();
  });

  test('anticipo + puntos mayores al total: ANTICIPO_AND_POINTS_EXCEED_TOTAL y rollback', async() => {
    getActiveConfig.mockResolvedValue({ earn_on_credit: false });
    getOrCreateCustomerPoints.mockResolvedValue({ total_points: 1000 });
    validateRedeem.mockReturnValue({ pointsDiscount: 50 });

    const result = await createSale(body({
      anticipo_amount: '960',
      anticipo_payment_method: 'Efectivo',
      points_redeemed: 500
    }), 1);

    expect(result).toEqual({ error: 'ANTICIPO_AND_POINTS_EXCEED_TOTAL' });
    expect(transaction.rollback).toHaveBeenCalled();
    expect(productStocks.findOne).not.toHaveBeenCalled();
  });

  test('anticipo + puntos igual al total: pasa los topes (llega a validar existencias)', async() => {
    getActiveConfig.mockResolvedValue({ earn_on_credit: false });
    getOrCreateCustomerPoints.mockResolvedValue({ total_points: 1000 });
    validateRedeem.mockReturnValue({ pointsDiscount: 50 });
    productStocks.findOne.mockResolvedValue(null);

    const result = await createSale(body({
      anticipo_amount: '950',
      anticipo_payment_method: 'Efectivo',
      points_redeemed: 500
    }), 1);

    expect(result).toEqual({ error: 'INSUFFICIENT_STOCK_FOR_PRODUCT_1' });
  });
});
