#!/usr/bin/env node
/* eslint-disable no-console */
/**
 * Corrige las pólizas automáticas que quedaron mal antes del arreglo del motor contable.
 *
 * Por defecto NO cambia nada: solo lista lo que haría (modo prueba). Para aplicar los
 * cambios hay que pasar --aplicar. Conviene correrlo primero en staging.
 *
 *   NODE_ENV=production node scripts/accounting/regenerar-polizas.js
 *   NODE_ENV=production node scripts/accounting/regenerar-polizas.js --aplicar
 *
 * Opciones:
 *   --aplicar            ejecuta los cambios (sin esto solo muestra)
 *   --desde=YYYY-MM-DD   solo documentos con fecha desde ese día
 *   --hasta=YYYY-MM-DD   solo documentos con fecha hasta ese día
 *
 * Qué busca:
 *   regenerar  Póliza con el cálculo viejo: venta de contado sin Caja, póliza que no
 *              cuadra (compra con descuento) o liquidación sin el descuento. Se revierte
 *              y se genera de nuevo con el cálculo corregido.
 *   generar    Documento que nunca tuvo póliza (se perdió por folio repetido o porque el
 *              mes no tenía período abierto). Si su póliza se canceló a mano, no la crea.
 *   revertir   Venta cancelada o eliminada, abono, pago o gasto borrado cuya póliza
 *              sigue activa.
 *
 * Además lista, sin cambiarlos, dos casos que necesitan una decisión a mano:
 *   - Compra cancelada antes de este arreglo con su póliza activa. Su mercancía nunca
 *     salió del inventario, así que revertir solo la póliza descuadraría el inventario
 *     contra la cuenta 115.
 *   - Venta que conserva el descuento de una liquidación que se borró. Su saldo quedó
 *     corto por ese descuento.
 *
 * Las pólizas canceladas que ya tenían reversa no necesitan nada: los reportes ahora
 * cuentan la original y la reversa, así que su neto ya queda en cero.
 *
 * Solo toca documentos cuyo mes tiene el período contable abierto; la reversa y la póliza
 * nueva van en ese mismo período y fecha. Lo de meses cerrados lo lista para que decidas
 * si reabrir el período. Cada documento va en su propia transacción: si uno falla, los
 * demás siguen y al final se muestra el error.
 */

const path = require('path');

const models = require(path.join(__dirname, '..', '..', 'src', 'models', 'index'));
const engine = require(path.join(__dirname, '..', '..', 'src', 'services', 'accountingEngine.service'));

const { sequelize, accountingPeriods } = models;
const { QueryTypes } = require('sequelize');

const args = process.argv.slice(2);
const APPLY = args.includes('--aplicar');
const argValue = (name) => {
  const found = args.find(a => a.startsWith(`--${name}=`));
  return found ? found.split('=')[1] : null;
};
const FROM = argValue('desde');
const TO = argValue('hasta');

const GENERATORS = {
  sale: engine.generateFromSale,
  'sale-payment': engine.generateFromSalePayment,
  purchase: engine.generateFromPurchase,
  'purch-payment': engine.generateFromPurchasePayment,
  expense: engine.generateFromExpense,
  'payroll-period': engine.generateFromPayroll
};

const table = (modelName) => {
  const name = models[modelName].getTableName();
  return typeof name === 'string' ? name : name.tableName;
};
const alive = (modelName, alias) => (models[modelName].options.paranoid ? `${alias}.deleted_at IS NULL` : '1=1');

const ACTIVE_VOUCHER = "v.deleted_at IS NULL AND v.status <> 'cancelada' AND v.type <> 'ajuste'";

const dateFilter = (column) => {
  const parts = [];
  if (FROM) parts.push(`${column} >= :from`);
  if (TO) parts.push(`${column} <= :to`);
  return parts.length ? `AND ${parts.join(' AND ')}` : '';
};

const query = (sql) => sequelize.query(sql, {
  replacements: { from: FROM, to: TO },
  type: QueryTypes.SELECT
});

// Cualquier póliza del documento, aunque esté cancelada: si alguien la canceló a mano con
// el documento vivo, fue a propósito y el script no la vuelve a crear.
const hasAnyVoucher = (refType, idColumn) => `EXISTS (
  SELECT 1 FROM accounting_vouchers v
   WHERE v.reference_type = '${refType}' AND v.reference_id = ${idColumn} AND v.deleted_at IS NULL)`;

// ─── Detección ────────────────────────────────────────────────────────────────

const findToRegenerate = async () => {
  const S = table('sales');
  const P = table('salePayments');

  const cashSales = await query(`
    SELECT 'sale' AS ref_type, s.id AS ref_id, s.sales_date AS doc_date,
           'venta de contado sin Caja' AS reason
      FROM ${S} s
      JOIN accounting_vouchers v ON v.reference_type = 'sale' AND v.reference_id = s.id AND ${ACTIVE_VOUCHER}
     WHERE ${alive('sales', 's')} AND s.status <> 'Cancelado' AND s.sales_type = 'Contado'
       AND (s.sales_total - COALESCE(s.anticipo_amount, 0) - COALESCE(s.points_discount, 0)) > 0
       AND NOT EXISTS (
         SELECT 1 FROM accounting_voucher_lines l
           JOIN accounting_accounts a ON a.id = l.account_id
          WHERE l.voucher_id = v.id AND a.code IN ('111', '112') AND l.debit > 0)
       ${dateFilter('s.sales_date')}`);

  const unbalanced = await query(`
    SELECT v.reference_type AS ref_type, v.reference_id AS ref_id, v.date AS doc_date,
           CONCAT('póliza ', v.folio, ' no cuadra') AS reason
      FROM accounting_vouchers v
      JOIN accounting_voucher_lines l ON l.voucher_id = v.id
     WHERE ${ACTIVE_VOUCHER} AND v.status = 'aplicada'
       AND v.reference_type IN ('sale', 'sale-payment', 'purchase', 'purch-payment', 'expense', 'payroll-period')
       ${dateFilter('v.date')}
     GROUP BY v.id, v.reference_type, v.reference_id, v.date, v.folio
    HAVING ROUND(SUM(l.debit), 2) <> ROUND(SUM(l.credit), 2)`);

  const settlements = await query(`
    SELECT 'sale-payment' AS ref_type, p.id AS ref_id, p.payment_date AS doc_date,
           'liquidación sin el descuento' AS reason
      FROM ${P} p
      JOIN ${S} s ON s.id = p.sale_id
      JOIN accounting_vouchers v ON v.reference_type = 'sale-payment' AND v.reference_id = p.id AND ${ACTIVE_VOUCHER}
     WHERE ${alive('salePayments', 'p')} AND p.payment_type = 'Liquidacion'
       AND COALESCE(s.settlement_discount, 0) > 0
       AND NOT EXISTS (
         SELECT 1 FROM accounting_voucher_lines l
           JOIN accounting_accounts a ON a.id = l.account_id
          WHERE l.voucher_id = v.id AND a.code = '412')
       ${dateFilter('p.payment_date')}`);

  return [...cashSales, ...unbalanced, ...settlements];
};

const findMissing = async () => {
  const sets = await Promise.all([
    query(`SELECT 'sale' AS ref_type, s.id AS ref_id, s.sales_date AS doc_date, 'venta sin póliza' AS reason
             FROM ${table('sales')} s
            WHERE ${alive('sales', 's')} AND s.status <> 'Cancelado' AND NOT ${hasAnyVoucher('sale', 's.id')}
            ${dateFilter('s.sales_date')}`),
    query(`SELECT 'sale-payment' AS ref_type, p.id AS ref_id, p.payment_date AS doc_date, 'cobro sin póliza' AS reason
             FROM ${table('salePayments')} p
            WHERE ${alive('salePayments', 'p')} AND NOT ${hasAnyVoucher('sale-payment', 'p.id')}
            ${dateFilter('p.payment_date')}`),
    query(`SELECT 'purchase' AS ref_type, c.id AS ref_id, c.purch_date AS doc_date, 'compra recibida sin póliza' AS reason
             FROM ${table('purchases')} c
            WHERE ${alive('purchases', 'c')} AND c.status <> 'Cancelado' AND c.received_at IS NOT NULL
              AND NOT ${hasAnyVoucher('purchase', 'c.id')}
            ${dateFilter('c.purch_date')}`),
    query(`SELECT 'purch-payment' AS ref_type, p.id AS ref_id, p.payment_date AS doc_date, 'pago de compra sin póliza' AS reason
             FROM ${table('purchasePayments')} p
            WHERE ${alive('purchasePayments', 'p')} AND NOT ${hasAnyVoucher('purch-payment', 'p.id')}
            ${dateFilter('p.payment_date')}`),
    query(`SELECT 'expense' AS ref_type, e.id AS ref_id, e.trans_date AS doc_date, 'gasto sin póliza' AS reason
             FROM ${table('expenses')} e
            WHERE ${alive('expenses', 'e')} AND NOT ${hasAnyVoucher('expense', 'e.id')}
            ${dateFilter('e.trans_date')}`),
    query(`SELECT 'payroll-period' AS ref_type, n.id AS ref_id, n.payment_date AS doc_date, 'nómina pagada sin póliza' AS reason
             FROM ${table('payrollPeriods')} n
            WHERE ${alive('payrollPeriods', 'n')} AND n.status = 'Pagado' AND NOT ${hasAnyVoucher('payroll-period', 'n.id')}
            ${dateFilter('n.payment_date')}`)
  ]);
  return sets.flat();
};

const findToReverse = async () => {
  const sets = await Promise.all([
    query(`SELECT DISTINCT 'sale' AS ref_type, s.id AS ref_id, v.date AS doc_date,
                  IF(s.deleted_at IS NULL, 'venta cancelada con póliza activa', 'venta eliminada con póliza activa') AS reason
             FROM ${table('sales')} s
             JOIN accounting_vouchers v ON v.reference_type = 'sale' AND v.reference_id = s.id AND ${ACTIVE_VOUCHER}
            WHERE (s.status = 'Cancelado' OR s.deleted_at IS NOT NULL) ${dateFilter('v.date')}`),
    query(`SELECT DISTINCT 'sale-payment' AS ref_type, p.id AS ref_id, v.date AS doc_date, 'abono borrado con póliza activa' AS reason
             FROM ${table('salePayments')} p
             JOIN accounting_vouchers v ON v.reference_type = 'sale-payment' AND v.reference_id = p.id AND ${ACTIVE_VOUCHER}
            WHERE p.deleted_at IS NOT NULL ${dateFilter('v.date')}`),
    query(`SELECT DISTINCT 'purch-payment' AS ref_type, p.id AS ref_id, v.date AS doc_date, 'pago de compra borrado con póliza activa' AS reason
             FROM ${table('purchasePayments')} p
             JOIN accounting_vouchers v ON v.reference_type = 'purch-payment' AND v.reference_id = p.id AND ${ACTIVE_VOUCHER}
            WHERE p.deleted_at IS NOT NULL ${dateFilter('v.date')}`),
    query(`SELECT DISTINCT 'expense' AS ref_type, e.id AS ref_id, v.date AS doc_date, 'gasto borrado con póliza activa' AS reason
             FROM ${table('expenses')} e
             JOIN accounting_vouchers v ON v.reference_type = 'expense' AND v.reference_id = e.id AND ${ACTIVE_VOUCHER}
            WHERE e.deleted_at IS NOT NULL ${dateFilter('v.date')}`)
  ]);
  return sets.flat();
};

// Casos que el script solo muestra: arreglarlos requiere decidir sobre inventario o cartera
const findToReview = async () => {
  const sets = await Promise.all([
    query(`SELECT DISTINCT 'purchase' AS ref_type, c.id AS ref_id, v.date AS doc_date,
                  'compra cancelada con póliza activa: revisar si la mercancía salió del inventario' AS reason
             FROM ${table('purchases')} c
             JOIN accounting_vouchers v ON v.reference_type = 'purchase' AND v.reference_id = c.id AND ${ACTIVE_VOUCHER}
            WHERE ${alive('purchases', 'c')} AND c.status = 'Cancelado' ${dateFilter('v.date')}`),
    query(`SELECT 'sale' AS ref_type, s.id AS ref_id, s.sales_date AS doc_date,
                  CONCAT('venta con descuento de liquidación borrada: al saldo le faltan ', s.settlement_discount) AS reason
             FROM ${table('sales')} s
            WHERE ${alive('sales', 's')} AND s.settlement_discount IS NOT NULL
              AND NOT EXISTS (
                SELECT 1 FROM ${table('salePayments')} p
                 WHERE p.sale_id = s.id AND p.payment_type = 'Liquidacion' AND ${alive('salePayments', 'p')})
            ${dateFilter('s.sales_date')}`)
  ]);
  return sets.flat();
};

// ─── Ejecución ────────────────────────────────────────────────────────────────

const toDay = (value) => (value instanceof Date ? value.toISOString() : String(value)).slice(0, 10);

const periodKey = (date) => {
  const d = new Date(toDay(date));
  return `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}`;
};

const run = async (action, item) => {
  const id = Number(item.ref_id);
  const t = await sequelize.transaction();
  try {
    if (action === 'revertir' || action === 'regenerar') {
      await engine.reverseVouchersForReference(item.ref_type, id, { transaction: t, samePeriodOnly: true });
    }
    if (action === 'generar' || action === 'regenerar') {
      await GENERATORS[item.ref_type](id, { transaction: t });
    }
    await t.commit();
    return 'ok';
  } catch (error) {
    await t.rollback();
    return `error: ${error.message}`;
  }
};

const main = async () => {
  const periods = await accountingPeriods.findAll({ attributes: ['year', 'month', 'status'] });
  const statusByKey = Object.fromEntries(periods.map(p => [`${p.year}-${p.month}`, p.status]));

  const plan = [
    ...(await findToReverse()).map(i => ({ action: 'revertir', ...i })),
    ...(await findToRegenerate()).map(i => ({ action: 'regenerar', ...i })),
    ...(await findMissing()).map(i => ({ action: 'generar', ...i }))
  ];

  // Un documento solo una vez (una póliza puede caer en dos búsquedas)
  const seen = new Set();
  const unique = plan.filter(i => {
    const key = `${i.ref_type}:${i.ref_id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  console.log(APPLY ? 'MODO APLICAR: se harán los cambios.' : 'MODO PRUEBA: no se cambia nada. Usa --aplicar para corregir.');
  if (FROM || TO) console.log(`Fechas: ${FROM || 'inicio'} a ${TO || 'hoy'}`);
  console.log(`Documentos encontrados: ${unique.length}\n`);

  const summary = {};
  for (const item of unique) {
    const status = statusByKey[periodKey(item.doc_date)];
    const ready = status === 'abierto';
    let result = ready ? 'listo' : `omitido: período ${status || 'inexistente'}`;

    if (APPLY && ready) {
      result = await run(item.action, item);
    }

    const bucket = `${item.action} / ${result.startsWith('error') ? 'error' : result.split(':')[0]}`;
    summary[bucket] = (summary[bucket] || 0) + 1;
    console.log(`${item.action.padEnd(9)} ${item.ref_type.padEnd(14)} #${String(item.ref_id).padEnd(7)} ${toDay(item.doc_date)}  ${item.reason}  → ${result}`);
  }

  console.log('\nResumen:');
  for (const [bucket, count] of Object.entries(summary)) {
    console.log(`  ${bucket}: ${count}`);
  }

  const review = await findToReview();
  console.log(`\nPara revisar a mano (el script no los cambia): ${review.length}`);
  for (const item of review) {
    console.log(`revisar   ${item.ref_type.padEnd(14)} #${String(item.ref_id).padEnd(7)} ${toDay(item.doc_date)}  ${item.reason}`);
  }
};

main()
  .catch(error => {
    console.error('Falló el script:', error);
    process.exitCode = 1;
  })
  .finally(() => sequelize.close());
