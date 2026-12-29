const { matchedData } = require('express-validator');
const { handleHttpError, handleForbidden, handleServerError } = require('../utils/handleErorr');
const { getPaginationParams, buildPaginationResponse } = require('../utils/pagination');
const { getAllowedBranchIds, canAccessBranch } = require('../utils/branchAccess');
const { purchases: purchasesModel } = require('../models/index');

const {
  getAllPurchases,
  getPurchase,
  getPurchasesBySupplier,
  getPurchasesByBranch,
  createPurchase,
  updatePurchase,
  cancelPurchase,
  deletePurchase,
  receivePurchase
} = require('../services/purchases');

/**
 * true si la compra existe y es de una sucursal a la que el usuario no tiene acceso.
 */
const purchaseOutOfScope = async (req, id) => {
  const purchase = await purchasesModel.findByPk(id, { attributes: ['id', 'branch_id'] });
  if (!purchase) return false;
  return !(await canAccessBranch(req, purchase.branch_id));
};

const getRecords = async (req, res) => {
  try {
    const { page, limit } = getPaginationParams(matchedData(req));
    const { purchases, total } = await getAllPurchases(req.branchId, page, limit);
    res.send(buildPaginationResponse('purchases', purchases, total, page, limit));
  } catch (error) {
    handleServerError(res, 'ERROR_GET_RECORDS', error);
  }
};

const getRecord = async (req, res) => {
  try {
    const { id } = matchedData(req);
    const purchase = await getPurchase(id);

    if (!purchase) {
      handleHttpError(res, `PURCHASE ${id} NOT EXISTS`, 404);
      return;
    }

    if (!(await canAccessBranch(req, purchase.branch_id))) {
      handleForbidden(res, 'RECORD_BRANCH_ACCESS_DENIED');
      return;
    }

    res.send({ purchase });
  } catch (error) {
    handleHttpError(res, `ERROR_GET_RECORD -> ${error}`, 400);
  }
};

const getRecordsBySupplier = async (req, res) => {
  try {
    const data = matchedData(req);
    const { page, limit } = getPaginationParams(data);
    const branchIds = await getAllowedBranchIds(req);
    const { purchases, total } = await getPurchasesBySupplier(data.supplier_id, page, limit, branchIds);
    res.send(buildPaginationResponse('purchases', purchases, total, page, limit));
  } catch (error) {
    handleHttpError(res, `ERROR_GET_RECORDS_BY_SUPPLIER -> ${error}`, 400);
  }
};

const getRecordsByBranch = async (req, res) => {
  try {
    const data = matchedData(req);
    const { page, limit } = getPaginationParams(data);
    const search = data.search ?? '';

    if (!(await canAccessBranch(req, data.branch_id))) {
      handleForbidden(res, 'BRANCH_ACCESS_DENIED');
      return;
    }

    const { purchases, total } = await getPurchasesByBranch(data.branch_id, page, limit, search, data.sortBy, data.sortOrder);
    res.send(buildPaginationResponse('purchases', purchases, total, page, limit));
  } catch (error) {
    handleHttpError(res, `ERROR_GET_RECORDS_BY_BRANCH -> ${error}`, 400);
  }
};

const addRecord = async (req, res) => {
  try {
    const data = matchedData(req);
    const userId = req.user.id;

    // La compra entra al inventario de la sucursal del cuerpo: debe ser una del usuario
    if (!(await canAccessBranch(req, data.branch_id))) {
      handleForbidden(res, 'BRANCH_ACCESS_DENIED');
      return;
    }

    const purchase = await createPurchase(data, userId);

    if (purchase && purchase.error) {
      handleHttpError(res, purchase.error, 400);
      return;
    }

    res.send({ purchase });
  } catch (error) {
    handleHttpError(res, `ERROR_ADDING_RECORD --> ${error}`, 400);
  }
};

const updateRecord = async (req, res) => {
  try {
    const data = matchedData(req);

    if (await purchaseOutOfScope(req, data.id)) {
      handleForbidden(res, 'RECORD_BRANCH_ACCESS_DENIED');
      return;
    }

    const purchase = await updatePurchase(data.id, data, req.user?.id);

    if (purchase && purchase.error) {
      handleHttpError(res, purchase.error, 400);
      return;
    }

    if (purchase && purchase.data && purchase.data.msg === 'NOT_FOUND') {
      handleHttpError(res, `PURCHASE ${data.id} NOT EXISTS`, 404);
      return;
    }

    res.send({ purchase });
  } catch (error) {
    handleHttpError(res, `ERROR_UPDATE_RECORD --> ${error}`, 400);
  }
};

const cancelRecord = async (req, res) => {
  try {
    const { id } = matchedData(req);

    if (await purchaseOutOfScope(req, id)) {
      handleForbidden(res, 'RECORD_BRANCH_ACCESS_DENIED');
      return;
    }

    const result = await cancelPurchase(id, req.user?.id);

    if (result && result.error === 'NOT_FOUND') {
      handleHttpError(res, `PURCHASE ${id} NOT EXISTS`, 404);
      return;
    }

    if (result && result.error) {
      handleHttpError(res, result.error, 400);
      return;
    }

    res.send({ purchase: result });
  } catch (error) {
    handleHttpError(res, `ERROR_CANCEL_RECORD --> ${error}`, 400);
  }
};

const deleteRecord = async (req, res) => {
  try {
    const { id } = matchedData(req);

    if (await purchaseOutOfScope(req, id)) {
      handleForbidden(res, 'RECORD_BRANCH_ACCESS_DENIED');
      return;
    }

    const result = await deletePurchase(id);

    if (result && result.error === 'NOT_FOUND') {
      handleHttpError(res, `PURCHASE ${id} NOT EXISTS`, 404);
      return;
    }

    if (result && result.error) {
      handleHttpError(res, result.error, 400);
      return;
    }

    res.send({ result });
  } catch (error) {
    handleHttpError(res, `ERROR_DELETE_RECORD --> ${error}`, 400);
  }
};

const receiveRecord = async (req, res) => {
  try {
    const { id } = matchedData(req);
    const userId = req.user.id;

    if (await purchaseOutOfScope(req, id)) {
      handleForbidden(res, 'RECORD_BRANCH_ACCESS_DENIED');
      return;
    }

    const result = await receivePurchase(id, userId);

    if (result && result.error === 'NOT_FOUND') {
      handleHttpError(res, `PURCHASE ${id} NOT EXISTS`, 404);
      return;
    }

    if (result && result.error) {
      handleHttpError(res, result.error, 409);
      return;
    }

    res.send({ purchase: result });
  } catch (error) {
    handleHttpError(res, `ERROR_RECEIVE_RECORD --> ${error}`, 400);
  }
};

module.exports = {
  getRecords,
  getRecord,
  getRecordsBySupplier,
  getRecordsByBranch,
  addRecord,
  updateRecord,
  cancelRecord,
  deleteRecord,
  receiveRecord
};
