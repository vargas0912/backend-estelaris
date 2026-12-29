// eslint-disable-next-line camelcase
const { expenses, branches, users, expense_types, sequelize } = require('../models/index');
const { Op } = require('sequelize');
const accountingEngine = require('./accountingEngine.service');
const { SORT_WHITELIST } = require('../constants/expenses');

const buildOrder = (sortBy, sortOrder) => {
  const safeSortOrder = sortOrder === 'ASC' ? 'ASC' : 'DESC';
  if (sortBy === 'expenseType') {
    return [[{ model: expense_types, as: 'expenseType' }, 'name', safeSortOrder]]; // eslint-disable-line camelcase
  }
  const safeSortBy = SORT_WHITELIST.filter(c => c !== 'expenseType').includes(sortBy) ? sortBy : 'id';
  return [[safeSortBy, safeSortOrder]];
};

// eslint-disable-next-line camelcase
const attributes = ['id', 'branch_id', 'user_id', 'expense_type_id', 'trans_date', 'expense_amount', 'notes', 'created_at', 'updated_at'];

const includes = [
  { model: branches, as: 'branch', attributes: ['id', 'name'] },
  { model: users, as: 'user', attributes: ['id', 'name', 'email'] },
  // eslint-disable-next-line camelcase
  { model: expense_types, as: 'expenseType', attributes: ['id', 'name'] }
];

/**
 * Lista de gastos. branchIds limita a esas sucursales (null = sin límite, superadmin).
 */
const getAllExpenses = async(page = 1, limit = 20, search = '', sortBy = 'id', sortOrder = 'DESC', branchIds = null) => {
  const offset = (page - 1) * limit;
  // eslint-disable-next-line camelcase
  const expenseTypeInclude = {
    model: expense_types, // eslint-disable-line camelcase
    as: 'expenseType',
    attributes: ['id', 'name'],
    ...(search ? { where: { name: { [Op.like]: `%${search}%` } }, required: true } : {})
  };
  const include = [
    { model: branches, as: 'branch', attributes: ['id', 'name'] },
    { model: users, as: 'user', attributes: ['id', 'name', 'email'] },
    expenseTypeInclude
  ];
  const { count, rows } = await expenses.findAndCountAll({
    attributes,
    include,
    ...(branchIds ? { where: { branch_id: branchIds } } : {}),
    order: buildOrder(sortBy, sortOrder),
    limit,
    offset,
    distinct: true
  });
  return { expenses: rows, total: count };
};

const getExpensesByBranch = async(branchId, page = 1, limit = 20, search = '', sortBy = 'id', sortOrder = 'DESC') => {
  const offset = (page - 1) * limit;
  // eslint-disable-next-line camelcase
  const expenseTypeInclude = {
    model: expense_types, // eslint-disable-line camelcase
    as: 'expenseType',
    attributes: ['id', 'name'],
    ...(search ? { where: { name: { [Op.like]: `%${search}%` } }, required: true } : {})
  };
  const include = [
    { model: branches, as: 'branch', attributes: ['id', 'name'] },
    { model: users, as: 'user', attributes: ['id', 'name', 'email'] },
    expenseTypeInclude
  ];
  const { count, rows } = await expenses.findAndCountAll({
    attributes,
    include,
    where: { branch_id: branchId },
    order: buildOrder(sortBy, sortOrder),
    limit,
    offset,
    distinct: true
  });
  return { expenses: rows, total: count };
};

const getExpense = async(id) => {
  const result = await expenses.findOne({
    attributes,
    include: includes,
    where: { id }
  });

  return result;
};

const addExpense = async(body, branchId, userId) => {
  const transaction = await sequelize.transaction();

  try {
    const result = await expenses.create({
      ...body,
      branch_id: branchId,
      user_id: userId
    }, { transaction });

    // Póliza del gasto en la misma transacción
    await accountingEngine.postInTransaction(transaction, `gasto #${result.id}`, sp =>
      accountingEngine.generateFromExpense(result.id, { transaction: sp })
    );

    await transaction.commit();
    return result;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

const updateExpense = async(id, body) => {
  // eslint-disable-next-line camelcase
  const { expense_type_id, trans_date, expense_amount, notes } = body;

  const transaction = await sequelize.transaction();

  try {
    const data = await expenses.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });

    if (!data) {
      await transaction.rollback();
      return {
        data: {
          msg: 'NOT_FOUND'
        }
      };
    }

    if (expense_type_id !== undefined) data.expense_type_id = expense_type_id; // eslint-disable-line camelcase
    if (trans_date !== undefined) data.trans_date = trans_date; // eslint-disable-line camelcase
    if (expense_amount !== undefined) data.expense_amount = expense_amount; // eslint-disable-line camelcase
    if (notes !== undefined) data.notes = notes;

    // Si cambió algo que va en la póliza, revertir la anterior y generar la nueva
    const affectsVoucher = ['expense_type_id', 'trans_date', 'expense_amount'].some(f => data.changed(f));

    const result = await data.save({ transaction });

    if (affectsVoucher) {
      await accountingEngine.postInTransaction(transaction, `edición del gasto #${id}`, async sp => {
        await accountingEngine.reverseVouchersForReference('expense', id, { transaction: sp });
        return accountingEngine.generateFromExpense(id, { transaction: sp });
      });
    }

    await transaction.commit();
    return result;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

const deleteExpense = async(id) => {
  const transaction = await sequelize.transaction();

  try {
    // Revertir la póliza del gasto en la misma transacción
    await accountingEngine.postInTransaction(transaction, `borrado del gasto #${id}`, sp =>
      accountingEngine.reverseVouchersForReference('expense', id, { transaction: sp })
    );

    const result = await expenses.destroy({
      where: { id },
      transaction
    });

    await transaction.commit();
    return result;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

module.exports = { getAllExpenses, getExpensesByBranch, getExpense, addExpense, updateExpense, deleteExpense };
