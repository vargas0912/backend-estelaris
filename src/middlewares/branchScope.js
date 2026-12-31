const { userBranches } = require('../models/index');
const { handleHttpError, handleForbidden, handleServerError } = require('../utils/handleErorr');
const { ROLE } = require('../constants/roles');
const { BRANCH_SCOPE } = require('../constants/errors');

const branchScope = async(req, res, next) => {
  try {
    if (req.user.role === ROLE.SUPERADMIN) {
      const branchId = parseInt(req.headers['x-branch-id'], 10);
      req.branchId = (!branchId || isNaN(branchId)) ? null : branchId;
      return next();
    }

    const branchId = parseInt(req.headers['x-branch-id'], 10);

    if (!branchId || isNaN(branchId)) {
      return handleHttpError(res, BRANCH_SCOPE.BRANCH_ID_REQUIRED, 400);
    }

    const assignment = await userBranches.findOne({
      where: {
        user_id: req.user.id,
        branch_id: branchId
      }
    });

    if (!assignment) {
      return handleForbidden(res, 'BRANCH_ACCESS_DENIED');
    }

    req.branchId = branchId;
    next();
  } catch (error) {
    return handleServerError(res, 'BRANCH_SCOPE_ERROR', error);
  }
};

module.exports = branchScope;
