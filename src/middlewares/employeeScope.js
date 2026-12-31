const { employees } = require('../models/index');
const { handleForbidden, handleServerError } = require('../utils/handleErorr');

/**
 * Middleware que verifica que el usuario autenticado tiene un empleado vinculado.
 * Establece req.employee con el registro completo del empleado.
 * @param {Request} req
 * @param {Response} res
 * @param {Function} next
 */
const employeeScope = async (req, res, next) => {
  try {
    const employee = await employees.findOne({ where: { user_id: req.user.id }, attributes: ['id', 'branch_id'] });

    if (!employee) {
      return handleForbidden(res, 'EMPLOYEE_SCOPE_NO_EMPLOYEE');
    }

    req.employee = employee;
    next();
  } catch (error) {
    return handleServerError(res, 'EMPLOYEE_SCOPE_ERROR', error);
  }
};

module.exports = employeeScope;
