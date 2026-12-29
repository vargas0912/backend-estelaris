const {
  sales,
  accountingVouchers,
  accountingVoucherLines
} = require('../../models/index');
const { generateFromSale } = require('../../services/accountingEngine.service');

jest.mock('../../models/index', () => ({
  accountingVouchers: {
    findOne: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
    findByPk: jest.fn()
  },
  accountingVoucherLines: { bulkCreate: jest.fn() },
  accountingPeriods: {
    findOne: jest.fn().mockResolvedValue({ id: 1 }),
    findByPk: jest.fn().mockResolvedValue({ id: 1, year: 2026, month: 12, status: 'abierto' })
  },
  accountingAccounts: {
    findOne: jest.fn(({ where }) =>
      Promise.resolve({ id: Number(where.code), allows_movements: true }))
  },
  sales: { findByPk: jest.fn() },
  pointTransactions: { findOne: jest.fn() },
  sequelize: {
    transaction: jest.fn().mockResolvedValue({ commit: jest.fn(), rollback: jest.fn() }),
    query: jest.fn().mockResolvedValue([{ max_seq: 0 }])
  }
}));

jest.mock('../../services/loyaltyPoints', () => ({ getActiveConfig: jest.fn() }));

const baseSale = {
  id: 1,
  branch_id: 1,
  user_id: 1,
  sales_date: '2026-12-01',
  points_discount: 0,
  points_earned: 0
};

const generateLines = async (sale) => {
  sales.findByPk.mockResolvedValue({ ...baseSale, ...sale });
  await generateFromSale(1);
  return accountingVoucherLines.bulkCreate.mock.calls[0][0];
};

const amountOf = (lines, accountId, side) => lines
  .filter(l => l.account_id === accountId)
  .reduce((acc, l) => acc + l[side], 0);

const totalOf = (lines, side) => lines.reduce((acc, l) => acc + l[side], 0);

describe('Accounting Engine - sale voucher (unit)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    accountingVouchers.findOne.mockResolvedValue(null);
    accountingVouchers.create.mockResolvedValue({ id: 1 });
    accountingVouchers.count.mockResolvedValue(0);
  });

  test('tax included in price: Sales is credited net of tax and the voucher balances', async () => {
    const lines = await generateLines({
      subtotal: '23936.20', discount_amount: '0.00', tax_amount: '3301.54', sales_total: '23936.20'
    });

    expect(amountOf(lines, 113, 'debit')).toBeCloseTo(23936.20, 2);
    expect(amountOf(lines, 411, 'credit')).toBeCloseTo(20634.66, 2);
    expect(amountOf(lines, 212, 'credit')).toBeCloseTo(3301.54, 2);
    expect(totalOf(lines, 'debit')).toBeCloseTo(totalOf(lines, 'credit'), 2);
  });

  test('header discount: voucher still balances', async () => {
    const lines = await generateLines({
      subtotal: '1000.00', discount_amount: '100.00', tax_amount: '137.93', sales_total: '900.00'
    });

    expect(amountOf(lines, 411, 'credit')).toBeCloseTo(862.07, 2);
    expect(amountOf(lines, 412, 'debit')).toBeCloseTo(100, 2);
    expect(totalOf(lines, 'debit')).toBeCloseTo(totalOf(lines, 'credit'), 2);
  });

  test('cash sale: Caja receives the money and Clientes nets to zero', async () => {
    const lines = await generateLines({
      sales_type: 'Contado', subtotal: '1160.00', discount_amount: '0.00', tax_amount: '160.00', sales_total: '1160.00'
    });

    expect(amountOf(lines, 111, 'debit')).toBeCloseTo(1160, 2);
    expect(amountOf(lines, 113, 'debit') - amountOf(lines, 113, 'credit')).toBeCloseTo(0, 2);
    expect(totalOf(lines, 'debit')).toBeCloseTo(totalOf(lines, 'credit'), 2);
  });

  test('cash sale with anticipo: Caja only gets what was not paid as anticipo', async () => {
    const lines = await generateLines({
      sales_type: 'Contado', subtotal: '1000.00', discount_amount: '0.00', tax_amount: '137.93', sales_total: '1000.00', anticipo_amount: '300.00'
    });

    expect(amountOf(lines, 111, 'debit')).toBeCloseTo(700, 2);
    // Los 300 del anticipo los abona la póliza del cobro del anticipo
    expect(amountOf(lines, 113, 'debit') - amountOf(lines, 113, 'credit')).toBeCloseTo(300, 2);
  });

  test('credit sale: no Caja line, the full total stays in Clientes', async () => {
    const lines = await generateLines({
      sales_type: 'Credito', subtotal: '1000.00', discount_amount: '0.00', tax_amount: '137.93', sales_total: '1000.00'
    });

    expect(amountOf(lines, 111, 'debit')).toBe(0);
    expect(amountOf(lines, 113, 'debit')).toBeCloseTo(1000, 2);
  });

  test('sale saved with tax added on top: voucher keeps balancing', async () => {
    const lines = await generateLines({
      subtotal: '1000.00', discount_amount: '0.00', tax_amount: '160.00', sales_total: '1160.00'
    });

    expect(amountOf(lines, 411, 'credit')).toBeCloseTo(1000, 2);
    expect(totalOf(lines, 'debit')).toBeCloseTo(totalOf(lines, 'credit'), 2);
  });
});
