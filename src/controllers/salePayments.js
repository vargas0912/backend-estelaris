const { matchedData } = require('express-validator');
const { handleHttpError, handleForbidden, handleServerError } = require('../utils/handleErorr');
const { getPaginationParams, buildPaginationResponse } = require('../utils/pagination');
const { getAllowedBranchIds, canAccessBranch } = require('../utils/branchAccess');

const {
  getAllPayments,
  getPaymentsBySale,
  getPayment,
  createPayment,
  deletePayment
} = require('../services/salePayments');

/**
 * Un abono se puede ver o borrar desde la sucursal donde se cobró o desde la
 * sucursal de la venta. Cualquier otra sucursal queda fuera.
 * @param {object} req Express request
 * @param {object} payment Abono con su venta (sale.branch_id)
 */
const paymentInScope = async (req, payment) => {
  if (await canAccessBranch(req, payment.branch_id)) return true;
  const saleBranchId = payment.sale ? payment.sale.branch_id : null;
  return saleBranchId ? canAccessBranch(req, saleBranchId) : false;
};

const getRecords = async (req, res) => {
  try {
    const { page, limit } = getPaginationParams(matchedData(req));
    const branchIds = await getAllowedBranchIds(req);
    const { payments, total } = await getAllPayments(page, limit, branchIds);
    res.send(buildPaginationResponse('payments', payments, total, page, limit));
  } catch (error) {
    handleServerError(res, 'ERROR_GET_RECORDS', error);
  }
};

const getRecordsBySale = async (req, res) => {
  try {
    const data = matchedData(req);
    const { page, limit } = getPaginationParams(data);
    const { payments, total } = await getPaymentsBySale(data.sale_id, page, limit);
    res.send(buildPaginationResponse('payments', payments, total, page, limit));
  } catch (error) {
    handleHttpError(res, `ERROR_GET_RECORDS_BY_SALE -> ${error}`, 400);
  }
};

const getRecord = async (req, res) => {
  try {
    const { id } = matchedData(req);
    const payment = await getPayment(id);

    if (!payment) {
      handleHttpError(res, `PAYMENT ${id} NOT EXISTS`, 404);
      return;
    }

    if (!(await paymentInScope(req, payment))) {
      handleForbidden(res, 'RECORD_BRANCH_ACCESS_DENIED');
      return;
    }

    res.send({ payment });
  } catch (error) {
    handleHttpError(res, `ERROR_GET_RECORD -> ${error}`, 400);
  }
};

const addRecord = async (req, res) => {
  try {
    const data = matchedData(req);
    const userId = req.user.id;
    const branchId = req.branchId || parseInt(req.headers['x-branch-id'], 10);

    if (!branchId || isNaN(branchId)) {
      handleHttpError(res, 'BRANCH_ID_REQUIRED', 400);
      return;
    }

    const payment = await createPayment(data, userId, branchId);

    if (payment && payment.error === 'NOT_FOUND') {
      handleHttpError(res, `SALE ${data.sale_id} NOT EXISTS`, 404);
      return;
    }

    if (payment && payment.error) {
      handleHttpError(res, payment.error, 422);
      return;
    }

    res.send({ payment });
  } catch (error) {
    handleHttpError(res, `ERROR_ADDING_RECORD --> ${error}`, 400);
  }
};

const deleteRecord = async (req, res) => {
  try {
    const { id } = matchedData(req);

    const payment = await getPayment(id);
    if (payment && !(await paymentInScope(req, payment))) {
      handleForbidden(res, 'RECORD_BRANCH_ACCESS_DENIED');
      return;
    }

    const result = await deletePayment(id);

    if (result && result.error === 'NOT_FOUND') {
      handleHttpError(res, `PAYMENT ${id} NOT EXISTS`, 404);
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

module.exports = {
  getRecords,
  getRecordsBySale,
  getRecord,
  addRecord,
  deleteRecord
};
