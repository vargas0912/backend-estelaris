const { productStocks, stockMovements, products, branches, sequelize } = require('../models/index');
const { Op } = require('sequelize');
const { SORT_WHITELIST } = require('../constants/productStocks');

const sanitizeFulltext = (str) => str.replace(/[+\-><()~*"@]/g, ' ').trim();

const buildFulltextQuery = (search) => {
  const words = sanitizeFulltext(search).split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  return words.map((w, i) => i === words.length - 1 ? `+${w}*` : `+${w}`).join(' ');
};

const sanitizeSort = (sortBy, sortOrder) => ({
  safeSortBy: SORT_WHITELIST.includes(sortBy) ? sortBy : 'id',
  safeSortOrder: sortOrder === 'ASC' ? 'ASC' : 'DESC'
});

const buildSortOrder = (safeSortBy, safeSortOrder) =>
  safeSortBy === 'product_name'
    ? [[{ model: products, as: 'product' }, 'name', safeSortOrder]]
    : [[safeSortBy, safeSortOrder]];

const attributes = [
  'id',
  'product_id',
  'branch_id',
  'quantity',
  'min_stock',
  'max_stock',
  'location',
  'last_count_date',
  'purch_id',
  'bar_code',
  'created_at',
  'updated_at'
];

const productAttributes = ['id', 'name', 'cost_price', 'unit_of_measure'];
const branchAttributes = ['id', 'name'];

const getAllProductStocks = async (branchId = null, page = 1, limit = 20, search = '') => {
  const offset = (page - 1) * limit;
  const where = branchId !== null ? { branch_id: branchId } : {};

  const productInclude = {
    model: products,
    as: 'product',
    attributes: productAttributes,
    ...(search
      ? {
          where: {
            [Op.or]: [
              { id: { [Op.like]: `%${search}%` } },
              search.length >= 3
                ? sequelize.where(
                  sequelize.literal('MATCH(`product`.`name`) AGAINST(:ftq IN BOOLEAN MODE)'),
                  { [Op.gt]: 0 }
                )
                : { name: { [Op.like]: `%${search}%` } }
            ]
          },
          required: true
        }
      : {})
  };

  const queryOptions = {
    attributes,
    where,
    include: [
      productInclude,
      {
        model: branches,
        as: 'branch',
        attributes: branchAttributes
      }
    ],
    limit,
    offset
  };
  if (search && search.length >= 3) queryOptions.replacements = { ftq: buildFulltextQuery(search) };

  const { count, rows } = await productStocks.findAndCountAll(queryOptions);
  return { stocks: rows, total: count };
};

const getProductStock = async (purchId) => {
  const result = await productStocks.findAll({
    attributes,
    where: {
      purch_id: purchId
    },
    include: [
      {
        model: products,
        as: 'product',
        attributes: productAttributes
      },
      {
        model: branches,
        as: 'branch',
        attributes: branchAttributes
      }
    ]
  });

  return result;
};

const getStocksByProduct = async (productId, page = 1, limit = 20, search = '') => {
  const offset = (page - 1) * limit;
  const { count, rows } = await productStocks.findAndCountAll({
    attributes,
    where: { product_id: productId },
    include: [
      {
        model: branches,
        as: 'branch',
        attributes: branchAttributes
      }
    ],
    limit,
    offset
  });
  return { stocks: rows, total: count };
};

const getStocksByBranch = async (branchId, page = 1, limit = 20, search = '', sortBy = 'id', sortOrder = 'DESC', inStock = null) => {
  const offset = (page - 1) * limit;
  const { safeSortBy, safeSortOrder } = sanitizeSort(sortBy, sortOrder);

  const where = { branch_id: branchId };
  if (inStock) where.quantity = { [Op.gt]: 0 };
  if (search) {
    const matchingProducts = await products.findAll({
      where: {
        [Op.or]: [
          { id: { [Op.like]: `%${search}%` } },
          { name: { [Op.like]: `%${search}%` } }
        ]
      },
      attributes: ['id']
    });
    const productIds = matchingProducts.map(p => p.id);
    where[Op.or] = [
      { bar_code: search },
      ...(productIds.length ? [{ product_id: { [Op.in]: productIds } }] : [])
    ];
  }

  const { count, rows } = await productStocks.findAndCountAll({
    attributes,
    where,
    include: [{ model: products, as: 'product', attributes: productAttributes }],
    order: buildSortOrder(safeSortBy, safeSortOrder),
    limit,
    offset
  });
  return { stocks: rows, total: count };
};

const addNewProductStock = async (body) => {
  const result = await productStocks.create(body);

  return result;
};

const updateProductStock = async (id, req) => {
  const {
    product_id: productId,
    branch_id: branchId,
    quantity,
    min_stock: minStock,
    max_stock: maxStock,
    location,
    last_count_date: lastCountDate
  } = req;

  const data = await productStocks.findByPk(id);

  if (!data) {
    return {
      data: {
        msg: 'NOT_FOUND'
      }
    };
  }

  data.product_id = productId || data.product_id;
  data.branch_id = branchId || data.branch_id;
  data.quantity = quantity !== undefined ? quantity : data.quantity;
  data.min_stock = minStock !== undefined ? minStock : data.min_stock;
  data.max_stock = maxStock !== undefined ? maxStock : data.max_stock;
  data.location = location !== undefined ? location : data.location;
  data.last_count_date = lastCountDate !== undefined ? lastCountDate : data.last_count_date;

  const result = await data.save();
  return result;
};

const deleteProductStock = async (id) => {
  const result = await productStocks.destroy({
    where: {
      id
    }
  });

  return result;
};

const updateFromPurchase = async (purchaseId, details, branchId, userId, transaction) => {
  // Agrupar detalles por product_id sumando qty si hay duplicados
  const grouped = {};
  for (const detail of details) {
    const pid = detail.product_id;
    const qty = parseFloat(detail.qty);
    grouped[pid] = (grouped[pid] || 0) + qty;
  }

  const today = new Date();

  for (const [productId, qty] of Object.entries(grouped)) {
    const barCode = `${productId}-${purchaseId}`;
    const minStock = parseFloat((qty * 0.25).toFixed(3));
    const maxStock = parseFloat((qty * 1.5).toFixed(3));

    const [stock, created] = await productStocks.findOrCreate({
      where: { bar_code: barCode, branch_id: branchId },
      defaults: {
        product_id: productId,
        quantity: qty,
        min_stock: minStock,
        max_stock: maxStock,
        purch_id: purchaseId,
        bar_code: barCode,
        last_count_date: today
      },
      transaction
    });

    if (!created) {
      // Releer con bloqueo antes de sumar: otra recepción al mismo lote no debe perder su cantidad
      await stock.reload({ transaction, lock: transaction.LOCK.UPDATE });
      stock.quantity = parseFloat((parseFloat(stock.quantity) + qty).toFixed(3));
      stock.purch_id = purchaseId;
      stock.bar_code = barCode;
      stock.last_count_date = today;
      await stock.save({ transaction });
    }

    await stockMovements.create({
      product_id: productId,
      branch_id: branchId,
      reference_type: 'purchase',
      reference_id: purchaseId,
      qty_change: qty,
      notes: `Recepción de compra #${purchaseId}`,
      created_by: userId
    }, { transaction });
  }
};

/**
 * Saca del inventario lo que entró con una compra que se cancela. Cada lote de la compra
 * debe tener todavía toda la cantidad recibida en su sucursal: si parte ya se vendió o se
 * traspasó, no se toca nada y regresa { error: 'PURCHASE_STOCK_ALREADY_USED' } (la
 * transacción del llamador se revierte).
 */
const revertFromPurchase = async (purchaseId, details, branchId, userId, transaction) => {
  const grouped = {};
  for (const detail of details) {
    grouped[detail.product_id] = (grouped[detail.product_id] || 0) + parseFloat(detail.qty);
  }

  for (const [productId, qty] of Object.entries(grouped)) {
    const stock = await productStocks.findOne({
      where: { bar_code: `${productId}-${purchaseId}`, branch_id: branchId },
      transaction,
      lock: transaction.LOCK.UPDATE
    });

    if (!stock || parseFloat(stock.quantity) < qty) {
      return { error: 'PURCHASE_STOCK_ALREADY_USED' };
    }

    stock.quantity = parseFloat((parseFloat(stock.quantity) - qty).toFixed(3));
    stock.last_count_date = new Date();
    await stock.save({ transaction });

    await stockMovements.create({
      product_id: productId,
      branch_id: branchId,
      reference_type: 'reversal',
      reference_id: purchaseId,
      qty_change: -qty,
      notes: `Cancelación de compra #${purchaseId}`,
      created_by: userId || null
    }, { transaction });
  }

  return { ok: true };
};

// Un movimiento con purch_id opera sobre su lote (bar_code); sin purch_id, fallback a product+branch
const buildLotWhere = (productId, purchId, branchId) => (
  purchId
    ? { bar_code: `${productId}-${purchId}`, branch_id: branchId }
    : { product_id: productId, branch_id: branchId }
);

/**
 * Descuenta stock en origen (dispatch) e ingresa en destino (receive) para transferencias.
 *
 * @param {string} action  'dispatch' | 'receive'
 * @param {number} transferId
 * @param {Array}  details  transferDetails con product_id, qty, qty_received
 * @param {number} fromBranchId
 * @param {number} toBranchId
 * @param {number} userId
 * @param {object} transaction  Sequelize transaction
 */
const updateFromTransfer = async (action, transferId, details, fromBranchId, toBranchId, userId, transaction) => {
  const today = new Date();

  for (const detail of details) {
    const productId = detail.product_id;

    if (action === 'dispatch') {
      const originStock = await productStocks.findOne({
        where: buildLotWhere(productId, detail.purch_id, fromBranchId),
        transaction,
        lock: transaction.LOCK.UPDATE
      });

      const qty = parseFloat(detail.qty);
      originStock.quantity = parseFloat((parseFloat(originStock.quantity) - qty).toFixed(3));
      originStock.last_count_date = today;
      await originStock.save({ transaction });

      await stockMovements.create({
        product_id: productId,
        branch_id: fromBranchId,
        reference_type: 'transfer',
        reference_id: transferId,
        qty_change: -qty,
        notes: `Salida por transferencia #${transferId}`,
        created_by: userId
      }, { transaction });
    }

    if (action === 'receive') {
      const qtyReceived = parseFloat(detail.qty_received);

      if (qtyReceived > 0) {
        const receiveBarCode = detail.purch_id ? `${productId}-${detail.purch_id}` : null;

        const [destStock, created] = await productStocks.findOrCreate({
          where: buildLotWhere(productId, detail.purch_id, toBranchId),
          defaults: {
            product_id: productId,
            quantity: qtyReceived,
            min_stock: parseFloat((qtyReceived * 0.25).toFixed(3)),
            max_stock: parseFloat((qtyReceived * 1.5).toFixed(3)),
            purch_id: detail.purch_id || null,
            bar_code: receiveBarCode,
            last_count_date: today
          },
          transaction
        });

        if (!created) {
          // Releer con bloqueo antes de sumar: otra entrada al mismo lote no debe perder su cantidad
          await destStock.reload({ transaction, lock: transaction.LOCK.UPDATE });
          destStock.quantity = parseFloat((parseFloat(destStock.quantity) + qtyReceived).toFixed(3));
          destStock.last_count_date = today;
          await destStock.save({ transaction });
        }

        await stockMovements.create({
          product_id: productId,
          branch_id: toBranchId,
          reference_type: 'transfer',
          reference_id: transferId,
          qty_change: qtyReceived,
          notes: `Entrada por transferencia #${transferId}`,
          created_by: userId
        }, { transaction });
      }
    }
  }
};

/**
 * Revierte el descuento de stock en origen cuando se cancela una transferencia En_Transito.
 */
const revertFromTransfer = async (transferId, details, fromBranchId, userId, transaction) => {
  const today = new Date();

  for (const detail of details) {
    const productId = detail.product_id;
    const qty = parseFloat(detail.qty);

    const originStock = await productStocks.findOne({
      where: buildLotWhere(productId, detail.purch_id, fromBranchId),
      transaction,
      lock: transaction.LOCK.UPDATE
    });

    if (!originStock) {
      throw new Error(`LOT_NOT_FOUND for product ${productId}`);
    }

    originStock.quantity = parseFloat((parseFloat(originStock.quantity) + qty).toFixed(3));
    originStock.last_count_date = today;
    await originStock.save({ transaction });

    await stockMovements.create({
      product_id: productId,
      branch_id: fromBranchId,
      reference_type: 'adjustment',
      reference_id: transferId,
      qty_change: qty,
      notes: `Reversal por cancelación de transferencia #${transferId}`,
      created_by: userId
    }, { transaction });
  }
};

module.exports = {
  getAllProductStocks,
  getProductStock,
  getStocksByProduct,
  getStocksByBranch,
  addNewProductStock,
  updateProductStock,
  deleteProductStock,
  updateFromPurchase,
  revertFromPurchase,
  updateFromTransfer,
  revertFromTransfer,
  buildLotWhere
};
