const { Op } = require('sequelize');

/**
 * Qué pólizas cuentan en los reportes, la balanza y el XML del SAT.
 *
 * Una póliza aplicada que después se cancela queda en 'cancelada' y se crea su reversa
 * (tipo 'ajuste', aplicada). Para que el neto quede en cero deben contar las dos: la
 * original y su reversa. Una póliza que se canceló estando en borrador nunca se aplicó
 * (applied_at es NULL) y no cuenta.
 */
const postedVoucherWhere = () => ({
  [Op.or]: [
    { status: 'aplicada' },
    { status: 'cancelada', applied_at: { [Op.ne]: null } }
  ]
});

/** Mismo criterio para SQL crudo; `alias` es el alias de accounting_vouchers. */
const postedVoucherSql = (alias = 'av') =>
  `(${alias}.status = 'aplicada' OR (${alias}.status = 'cancelada' AND ${alias}.applied_at IS NOT NULL))`;

module.exports = { postedVoucherWhere, postedVoucherSql };
