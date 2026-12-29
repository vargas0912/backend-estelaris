const { userBranches } = require('../models/index');
const { ROLE } = require('../constants/roles');

/**
 * Sucursales a las que el usuario de la sesión tiene acceso.
 * El superadmin no tiene límite y regresa null. Para los demás roles se leen
 * sus asignaciones en user_branches una sola vez por petición.
 * @param {import('express').Request} req Request con req.user
 * @returns {Promise<number[]|null>} ids de sucursal, o null si no hay límite
 */
const getAllowedBranchIds = async(req) => {
  if (req.user && req.user.role === ROLE.SUPERADMIN) return null;

  if (!req.allowedBranchIds) {
    const rows = await userBranches.findAll({
      attributes: ['branch_id'],
      where: { user_id: req.user.id },
      raw: true
    });
    req.allowedBranchIds = rows.map(r => Number(r.branch_id));
  }

  return req.allowedBranchIds;
};

/**
 * Indica si el usuario de la sesión puede trabajar con la sucursal dada.
 * @param {import('express').Request} req Request con req.user
 * @param {number|string} branchId Sucursal a revisar
 * @returns {Promise<boolean>}
 */
const canAccessBranch = async(req, branchId) => {
  const allowed = await getAllowedBranchIds(req);
  if (allowed === null) return true;
  return allowed.includes(Number(branchId));
};

module.exports = { getAllowedBranchIds, canAccessBranch };
