const { matchedData } = require('express-validator');
const { handleHttpError, handleCatchError } = require('../utils/handleErorr');
const { getPaginationParams, buildPaginationResponse } = require('../utils/pagination');

const { getEmployee } = require('../services/employees');
const { getPayrollLinesByEmployee, getPayrollLineByEmployee } = require('../services/payrollLines');
const { getVacationsByEmployee, requestVacation } = require('../services/employeeVacations');
const { getLoansByEmployee, requestLoan } = require('../services/employeeLoans');

const getProfile = async (req, res) => {
  try {
    const employee = await getEmployee(req.employee.id);
    res.send({ employee });
  } catch (error) {
    handleCatchError(res, 'ERROR_GET_PROFILE', error);
  }
};

const getPayroll = async (req, res) => {
  try {
    const { page, limit } = getPaginationParams({ page: req.query.page, limit: req.query.limit });
    const { lines, total } = await getPayrollLinesByEmployee(req.employee.id, page, limit);
    res.send(buildPaginationResponse('payrollLines', lines, total, page, limit));
  } catch (error) {
    handleCatchError(res, 'ERROR_GET_PAYROLL', error);
  }
};

const getPayrollLine = async (req, res) => {
  try {
    const lineId = req.params.line_id;
    const line = await getPayrollLineByEmployee(lineId, req.employee.id);

    if (!line) {
      handleHttpError(res, `PAYROLL_LINE ${lineId} NOT EXISTS`, 404);
      return;
    }

    res.send({ line });
  } catch (error) {
    handleCatchError(res, 'ERROR_GET_PAYROLL_LINE', error);
  }
};

const getVacations = async (req, res) => {
  try {
    const { page, limit } = getPaginationParams({ page: req.query.page, limit: req.query.limit });
    const { vacations, total } = await getVacationsByEmployee(req.employee.id, page, limit);
    res.send(buildPaginationResponse('vacations', vacations, total, page, limit));
  } catch (error) {
    handleCatchError(res, 'ERROR_GET_VACATIONS', error);
  }
};

const createVacationRequest = async (req, res) => {
  try {
    const validatedData = matchedData(req);
    const vacation = await requestVacation(validatedData, req.employee.id);
    res.status(201).send({ vacation });
  } catch (error) {
    handleCatchError(res, 'ERROR_REQUEST_VACATION', error);
  }
};

const getLoans = async (req, res) => {
  try {
    const { page, limit } = getPaginationParams({ page: req.query.page, limit: req.query.limit });
    const { loans, total } = await getLoansByEmployee(req.employee.id, page, limit);
    res.send(buildPaginationResponse('loans', loans, total, page, limit));
  } catch (error) {
    handleCatchError(res, 'ERROR_GET_LOANS', error);
  }
};

const createLoanRequest = async (req, res) => {
  try {
    const validatedData = matchedData(req);
    const loan = await requestLoan(
      { ...validatedData, employee_id: req.employee.id, branch_id: req.employee.branch_id },
      req.user.id
    );
    res.status(201).send({ loan });
  } catch (error) {
    handleCatchError(res, 'ERROR_REQUEST_LOAN', error);
  }
};

module.exports = { getProfile, getPayroll, getPayrollLine, getVacations, createVacationRequest, getLoans, createLoanRequest };
