const { matchedData } = require('express-validator');
const { handleHttpError, handleForbidden, handleServerError } = require('../utils/handleErorr');
const { getPaginationParams, buildPaginationResponse } = require('../utils/pagination');
const { users, privileges: privilegesModel } = require('../models/index');
const { ROLE } = require('../constants/roles');
const { getMissingPrivileges } = require('../services/user-privileges');
const { getTemplatePrivilegeIds } = require('../services/privilege-templates');

const { getAllEmployees, getEmployee, getEmployeesByBranch, addNewEmployee, updateEmployee, deleteEmployee, grantEmployeeAccess, assignEmployeeAccess, revokeEmployeeAccess } = require('../services/employees');

/**
 * true si quien llama no es superadmin y los privilegios traen alguno que no tiene.
 * @param {object} req Express request
 * @param {number[]} privilegeIds Privilegios que recibiría el usuario
 */
const grantsUnownedPrivileges = async(req, privilegeIds) => {
  if (req.user.role === ROLE.SUPERADMIN) return false;
  const missing = await getMissingPrivileges(req.user.id, privilegeIds);
  return missing.length > 0;
};

/**
 * Obtener lista de registros
 * @param {*} req Request
 * @param {*} res Response
 */
const getRecords = async(req, res) => {
  try {
    const data = matchedData(req);
    const { page, limit } = getPaginationParams(data);
    const search = data.search ?? '';
    const active = data.active ?? null;
    const { employees, total } = await getAllEmployees(req.branchId, page, limit, search, active);
    res.send(buildPaginationResponse('employees', employees, total, page, limit));
  } catch (error) {
    handleServerError(res, 'ERROR_GET_RECORDS', error);
  }
};

/**
 * Obtener detalle de un registro
 * @param {Request} req Request param
 * @param {Response} res Response param
 */
const getRecord = async(req, res) => {
  try {
    const { id } = matchedData(req);

    const employee = await getEmployee(id);

    if (!employee) {
      handleHttpError(res, `EMPLOYEE ${id} NOT EXISTS`, 404);
      return;
    }

    res.send({ employee });
  } catch (error) {
    handleHttpError(res, `ERROR_GET_RECORD -> ${error}`, 400);
  }
};

/**
 * Obtener empleados por sucursal
 * @param {Request} req Request param con branch_id en params
 * @param {Response} res Response param
 */
const getRecordsByBranch = async (req, res) => {
  try {
    const data = matchedData(req);
    const { page, limit } = getPaginationParams(data);
    const search = data.search ?? '';
    const active = data.active ?? null;
    const { employees, total } = await getEmployeesByBranch(data.branch_id, page, limit, search, active);
    res.send(buildPaginationResponse('employees', employees, total, page, limit));
  } catch (error) {
    handleServerError(res, 'ERROR_GET_RECORDS_BY_BRANCH', error);
  }
};

/**
 * Agregar un nuevo registro
 * @param {*} req
 * @param {*} res
 */
const addRecord = async(req, res) => {
  try {
    req = matchedData(req);

    const employee = await addNewEmployee(req);

    res.send({ employee });
  } catch (error) {
    handleHttpError(res, `ERROR_ADDING_RECORD --> ${error}`, 400);
  }
};

const updateRecord = async(req, res) => {
  try {
    req = matchedData(req);

    const employee = await updateEmployee(req.id, req);

    res.send({ employee });
  } catch (error) {
    handleHttpError(res, `ERROR_UPDATE_RECORD --> ${error}`, 400);
  }
};

const deleteRecord = async(req, res) => {
  try {
    req = matchedData(req);

    const result = await deleteEmployee(req.id);
    res.send({ result });
  } catch (error) {
    handleHttpError(res, `ERROR_DELETE_RECORD --> ${error}`, 400);
  }
};

const grantAccess = async(req, res) => {
  try {
    const { id, email, template_id: templateId } = matchedData(req);

    // La plantilla no puede dar privilegios que quien da el acceso no tiene
    if (templateId !== undefined && templateId !== null &&
      await grantsUnownedPrivileges(req, await getTemplatePrivilegeIds(templateId))) {
      handleForbidden(res, 'FORBIDDEN_CANNOT_GRANT_UNOWNED_PRIVILEGES');
      return;
    }

    const result = await grantEmployeeAccess(id, email, templateId, req.user.id);

    if (result.error === 'EMPLOYEE_NOT_FOUND' || result.error === 'TEMPLATE_NOT_FOUND') {
      handleHttpError(res, result.error, 404);
      return;
    }

    if (result.error) {
      handleHttpError(res, result.error, 422);
      return;
    }

    res.status(201).send(result);
  } catch (error) {
    handleHttpError(res, `ERROR_GRANT_ACCESS --> ${error}`, 400);
  }
};

const assignAccess = async (req, res) => {
  try {
    const { id, user_id: userId, privileges } = matchedData(req);

    if (req.user.role !== ROLE.SUPERADMIN) {
      const target = await users.findByPk(userId, { attributes: ['id', 'role'] });
      if (target && target.role === ROLE.SUPERADMIN) {
        handleForbidden(res, 'FORBIDDEN_CANNOT_MODIFY_SUPERADMIN_PRIVILEGES');
        return;
      }

      const rows = await privilegesModel.findAll({ where: { codename: privileges || [] }, attributes: ['id'], raw: true });
      if (await grantsUnownedPrivileges(req, rows.map(r => r.id))) {
        handleForbidden(res, 'FORBIDDEN_CANNOT_GRANT_UNOWNED_PRIVILEGES');
        return;
      }
    }

    const result = await assignEmployeeAccess(id, userId, privileges, req.user.id);

    if (result.error === 'EMPLOYEE_NOT_FOUND' || result.error === 'USER_NOT_FOUND') {
      handleHttpError(res, result.error, 404);
      return;
    }

    if (result.error) {
      handleHttpError(res, result.error, 422);
      return;
    }

    res.status(201).send(result);
  } catch (error) {
    handleHttpError(res, `ERROR_ASSIGN_ACCESS --> ${error}`, 400);
  }
};

const revokeAccess = async (req, res) => {
  try {
    const { id } = matchedData(req);
    const result = await revokeEmployeeAccess(id, req.user.id);

    if (result.error === 'EMPLOYEE_NOT_FOUND') {
      handleHttpError(res, result.error, 404);
      return;
    }

    if (result.error) {
      handleHttpError(res, result.error, 422);
      return;
    }

    res.send(result);
  } catch (error) {
    handleHttpError(res, `ERROR_REVOKE_ACCESS --> ${error}`, 400);
  }
};

module.exports = { getRecord, getRecords, getRecordsByBranch, addRecord, updateRecord, deleteRecord, grantAccess, assignAccess, revokeAccess };
