const { matchedData } = require('express-validator');
const { handleHttpError, handleForbidden, handleServerError } = require('../utils/handleErorr');
const { getPaginationParams, buildPaginationResponse } = require('../utils/pagination');
const { canAccessBranch } = require('../utils/branchAccess');
const { sales: salesModel } = require('../models/index');

const {
  getAllSales,
  getSale,
  getSalesByCustomer,
  getSalesByBranch,
  getOverdueSales,
  createSale,
  updateSale,
  cancelSale,
  deleteSale,
  settleSale,
  getSettledSales,
  searchCollectibleSales
} = require('../services/sales');

/**
 * true si la venta existe y es de una sucursal a la que el usuario no tiene acceso.
 * Si no existe regresa false para que el servicio responda 404 como siempre.
 */
const saleOutOfScope = async (req, id) => {
  const sale = await salesModel.findByPk(id, { attributes: ['id', 'branch_id'] });
  if (!sale) return false;
  return !(await canAccessBranch(req, sale.branch_id));
};

const getRecords = async (req, res) => {
  try {
    const data = matchedData(req);
    const { page, limit } = getPaginationParams(data);
    const search = data.search ?? '';
    const salesType = data.sales_type ?? null;
    const { sales, total } = await getAllSales(req.branchId, page, limit, search, data.sortBy, data.sortOrder, salesType);
    res.send(buildPaginationResponse('sales', sales, total, page, limit));
  } catch (error) {
    handleServerError(res, 'ERROR_GET_RECORDS', error);
  }
};

const getRecord = async (req, res) => {
  try {
    const { id } = matchedData(req);
    const sale = await getSale(id);

    if (!sale) {
      handleHttpError(res, `SALE ${id} NOT EXISTS`, 404);
      return;
    }

    res.send({ sale });
  } catch (error) {
    handleHttpError(res, `ERROR_GET_RECORD -> ${error}`, 400);
  }
};

const getRecordsByCustomer = async (req, res) => {
  try {
    const data = matchedData(req);
    const { page, limit } = getPaginationParams(data);
    const search = data.search ?? '';
    const salesType = data.sales_type ?? null;
    const { sales, total } = await getSalesByCustomer(data.customer_id, page, limit, search, salesType);
    res.send(buildPaginationResponse('sales', sales, total, page, limit));
  } catch (error) {
    handleHttpError(res, `ERROR_GET_RECORDS_BY_CUSTOMER -> ${error}`, 400);
  }
};

const getRecordsByBranch = async (req, res) => {
  try {
    const data = matchedData(req);
    const { page, limit } = getPaginationParams(data);
    const search = data.search ?? '';
    const salesType = data.sales_type ?? null;

    if (!(await canAccessBranch(req, data.branch_id))) {
      handleForbidden(res, 'BRANCH_ACCESS_DENIED');
      return;
    }

    const { sales, total } = await getSalesByBranch(data.branch_id, page, limit, search, data.sortBy, data.sortOrder, salesType);
    res.send(buildPaginationResponse('sales', sales, total, page, limit));
  } catch (error) {
    handleHttpError(res, `ERROR_GET_RECORDS_BY_BRANCH -> ${error}`, 400);
  }
};

const getOverdueRecords = async (req, res) => {
  try {
    const data = matchedData(req);
    const { page, limit } = getPaginationParams(data);
    const search = data.search ?? '';
    const { sales, total } = await getOverdueSales(page, limit, search);
    res.send(buildPaginationResponse('sales', sales, total, page, limit));
  } catch (error) {
    handleServerError(res, 'ERROR_GET_OVERDUE_RECORDS', error);
  }
};

const addRecord = async (req, res) => {
  try {
    const data = matchedData(req);
    const userId = req.user.id;

    // La venta descuenta inventario de la sucursal del cuerpo: debe ser una del usuario
    if (!(await canAccessBranch(req, data.branch_id))) {
      handleForbidden(res, 'BRANCH_ACCESS_DENIED');
      return;
    }

    const sale = await createSale(data, userId);

    if (sale && sale.error) {
      const is422 = sale.error.startsWith('INSUFFICIENT_') || sale.error.startsWith('POINTS_');
      const status = sale.error === 'SALE_PRICES_CHANGED' ? 409 : (is422 ? 422 : 400);
      handleHttpError(res, sale.error, status);
      return;
    }

    res.send({ sale });
  } catch (error) {
    handleHttpError(res, `ERROR_ADDING_RECORD --> ${error}`, 400);
  }
};

const updateRecord = async (req, res) => {
  try {
    const data = matchedData(req);

    if (await saleOutOfScope(req, data.id)) {
      handleForbidden(res, 'RECORD_BRANCH_ACCESS_DENIED');
      return;
    }

    const sale = await updateSale(data.id, data);

    if (sale && sale.error) {
      handleHttpError(res, sale.error, 400);
      return;
    }

    if (sale && sale.data && sale.data.msg === 'NOT_FOUND') {
      handleHttpError(res, `SALE ${data.id} NOT EXISTS`, 404);
      return;
    }

    res.send({ sale });
  } catch (error) {
    handleHttpError(res, `ERROR_UPDATE_RECORD --> ${error}`, 400);
  }
};

const cancelRecord = async (req, res) => {
  try {
    const { id } = matchedData(req);
    const userId = req.user.id;

    if (await saleOutOfScope(req, id)) {
      handleForbidden(res, 'RECORD_BRANCH_ACCESS_DENIED');
      return;
    }

    const result = await cancelSale(id, userId);

    if (result && result.error === 'NOT_FOUND') {
      handleHttpError(res, `SALE ${id} NOT EXISTS`, 404);
      return;
    }

    if (result && result.error) {
      handleHttpError(res, result.error, 422);
      return;
    }

    res.send({ sale: result });
  } catch (error) {
    handleHttpError(res, `ERROR_CANCEL_RECORD --> ${error}`, 400);
  }
};

const deleteRecord = async (req, res) => {
  try {
    const { id } = matchedData(req);
    const userId = req.user.id;

    if (await saleOutOfScope(req, id)) {
      handleForbidden(res, 'RECORD_BRANCH_ACCESS_DENIED');
      return;
    }

    const result = await deleteSale(id, userId);

    if (result && result.error === 'NOT_FOUND') {
      handleHttpError(res, `SALE ${id} NOT EXISTS`, 404);
      return;
    }

    if (result && result.error) {
      handleHttpError(res, result.error, 422);
      return;
    }

    res.send({ result });
  } catch (error) {
    handleHttpError(res, `ERROR_DELETE_RECORD --> ${error}`, 400);
  }
};

const settleRecord = async (req, res) => {
  try {
    const data = matchedData(req);
    const userId = req.user.id;
    // superadmin has req.branchId = null (branchScope skips header) — fall back to header
    const branchId = req.branchId || parseInt(req.headers['x-branch-id'], 10);

    if (!branchId || isNaN(branchId)) {
      handleHttpError(res, 'BRANCH_ID_REQUIRED', 400);
      return;
    }

    const result = await settleSale(data.id, data, userId, branchId);

    if (result.error) {
      return handleHttpError(res, result.error, result.error === 'NOT_FOUND' ? 404 : 400);
    }

    res.send({ sale: result });
  } catch (error) {
    handleHttpError(res, `ERROR_SETTLE_RECORD --> ${error}`, 400);
  }
};

const getCollectibleRecords = async (req, res) => {
  try {
    const { search } = matchedData(req);
    const sales = await searchCollectibleSales(search);
    res.send({ sales });
  } catch (error) {
    handleServerError(res, 'ERROR_SEARCH_COLLECTIBLE_SALES', error);
  }
};

const getSettlementRecords = async (req, res) => {
  try {
    const data = matchedData(req);
    const { page, limit } = getPaginationParams(data);
    const search = data.search ?? '';
    const { sales, total } = await getSettledSales(page, limit, search);
    res.send(buildPaginationResponse('sales', sales, total, page, limit));
  } catch (error) {
    handleServerError(res, 'ERROR_GET_SETTLEMENTS', error);
  }
};

module.exports = {
  getRecords,
  getRecord,
  getRecordsByCustomer,
  getRecordsByBranch,
  getOverdueRecords,
  addRecord,
  updateRecord,
  cancelRecord,
  deleteRecord,
  settleRecord,
  getSettlementRecords,
  getCollectibleRecords
};
