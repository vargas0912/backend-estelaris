const { matchedData } = require('express-validator');
const { handleHttpError, handleServerError, handleCatchError } = require('../utils/handleErorr');
const { getPaginationParams, buildPaginationResponse } = require('../utils/pagination');

const { getAllAccounts, getAccountsTree, getAccount, addAccount, updateAccount, deleteAccount } = require('../services/accountingAccounts');

const getRecords = async (req, res) => {
  try {
    const data = matchedData(req);
    const { page, limit } = getPaginationParams(data);
    const search = data.search ?? '';
    const { accounts, total } = await getAllAccounts(page, limit, search);
    res.send(buildPaginationResponse('accounts', accounts, total, page, limit));
  } catch (error) {
    handleServerError(res, 'ERROR_GET_RECORDS', error);
  }
};

const getTree = async (req, res) => {
  try {
    const tree = await getAccountsTree();
    res.send({ tree });
  } catch (error) {
    handleServerError(res, 'ERROR_GET_TREE', error);
  }
};

const getRecord = async (req, res) => {
  try {
    const { id } = matchedData(req);
    const account = await getAccount(id);

    if (!account) {
      handleHttpError(res, `ACCOUNTING_ACCOUNT ${id} NOT EXISTS`, 404);
      return;
    }

    res.send({ account });
  } catch (error) {
    handleCatchError(res, 'ERROR_GET_RECORD', error);
  }
};

const addRecord = async (req, res) => {
  try {
    const body = matchedData(req);
    const account = await addAccount(body);
    res.send({ account });
  } catch (error) {
    handleCatchError(res, 'ERROR_ADDING_RECORD', error);
  }
};

const updateRecord = async (req, res) => {
  try {
    const body = matchedData(req);
    const account = await updateAccount(body.id, body);

    if (!account) {
      handleHttpError(res, `ACCOUNTING_ACCOUNT ${body.id} NOT EXISTS`, 404);
      return;
    }

    res.send({ account });
  } catch (error) {
    handleCatchError(res, 'ERROR_UPDATE_RECORD', error);
  }
};

const deleteRecord = async (req, res) => {
  try {
    const { id } = matchedData(req);
    const result = await deleteAccount(id);

    if (!result) {
      handleHttpError(res, `ACCOUNTING_ACCOUNT ${id} NOT EXISTS`, 404);
      return;
    }

    res.send({ result });
  } catch (error) {
    handleCatchError(res, 'ERROR_DELETE_RECORD', error);
  }
};

module.exports = { getRecords, getTree, getRecord, addRecord, updateRecord, deleteRecord };
