const { matchedData } = require('express-validator');
const { handleHttpError, handleCatchError } = require('../utils/handleErorr');
const {
  getJournal: getJournalService,
  getLedger: getLedgerService,
  getTrialBalance: getTrialBalanceService,
  getBalanceSheet: getBalanceSheetService,
  getIncomeStatement: getIncomeStatementService
} = require('../services/accountingReports.service');

const getJournal = async (req, res) => {
  try {
    const filters = matchedData(req, { locations: ['query'] });
    if (filters.period_id) filters.period_id = parseInt(filters.period_id);
    if (filters.branch_id) filters.branch_id = parseInt(filters.branch_id);
    const data = await getJournalService(filters);
    res.send({ vouchers: data });
  } catch (error) {
    handleCatchError(res, 'ERROR_GET_JOURNAL', error);
  }
};

const getLedger = async (req, res) => {
  try {
    const filters = matchedData(req, { locations: ['query'] });
    if (filters.account_id) filters.account_id = parseInt(filters.account_id);
    if (filters.period_id) filters.period_id = parseInt(filters.period_id);
    const data = await getLedgerService(filters);
    res.send(data);
  } catch (error) {
    if (error.message === 'ACCOUNT_NOT_FOUND') {
      return handleHttpError(res, 'ACCOUNT_NOT_FOUND', 404);
    }
    handleCatchError(res, 'ERROR_GET_LEDGER', error);
  }
};

const getTrialBalance = async (req, res) => {
  try {
    const filters = matchedData(req, { locations: ['query'] });
    if (filters.period_id) filters.period_id = parseInt(filters.period_id);
    const data = await getTrialBalanceService(filters);
    res.send(data);
  } catch (error) {
    handleCatchError(res, 'ERROR_GET_TRIAL_BALANCE', error);
  }
};

const getBalanceSheet = async (req, res) => {
  try {
    const filters = matchedData(req, { locations: ['query'] });
    if (filters.period_id) filters.period_id = parseInt(filters.period_id);
    const data = await getBalanceSheetService(filters);
    res.send(data);
  } catch (error) {
    handleCatchError(res, 'ERROR_GET_BALANCE_SHEET', error);
  }
};

const getIncomeStatement = async (req, res) => {
  try {
    const filters = matchedData(req, { locations: ['query'] });
    if (filters.period_id) filters.period_id = parseInt(filters.period_id);
    if (filters.branch_id) filters.branch_id = parseInt(filters.branch_id);
    const data = await getIncomeStatementService(filters);
    res.send(data);
  } catch (error) {
    handleCatchError(res, 'ERROR_GET_INCOME_STATEMENT', error);
  }
};

module.exports = { getJournal, getLedger, getTrialBalance, getBalanceSheet, getIncomeStatement };
