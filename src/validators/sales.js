const { check } = require('express-validator');
const validateResults = require('../utils/handleValidator');
const { SALES_VALIDATORS, SORT_WHITELIST, SALE_TAX_RATE } = require('../constants/sales');
const { paginationChecks, sortChecks } = require('./shared');

const valiSettleRecord = [
  check('id')
    .exists().withMessage(SALES_VALIDATORS.ID_NOT_EXISTS).bail()
    .notEmpty().withMessage(SALES_VALIDATORS.ID_IS_EMPTY).bail()
    .isInt({ min: 1 }).withMessage(SALES_VALIDATORS.ID_INVALID).bail()
    .toInt(),
  check('settlement_amount')
    .exists().withMessage(SALES_VALIDATORS.SETTLEMENT_AMOUNT_NOT_EXISTS).bail()
    .notEmpty().withMessage(SALES_VALIDATORS.SETTLEMENT_AMOUNT_NOT_EXISTS).bail()
    .isDecimal({ decimal_digits: '0,2', force_decimal: false }).withMessage(SALES_VALIDATORS.SETTLEMENT_AMOUNT_INVALID).bail()
    .custom(val => parseFloat(val) > 0).withMessage(SALES_VALIDATORS.SETTLEMENT_AMOUNT_INVALID),
  check('payment_date')
    .exists().withMessage(SALES_VALIDATORS.SETTLEMENT_PAYMENT_DATE_NOT_EXISTS).bail()
    .notEmpty().withMessage(SALES_VALIDATORS.SETTLEMENT_PAYMENT_DATE_NOT_EXISTS).bail()
    .isDate().withMessage(SALES_VALIDATORS.SETTLEMENT_PAYMENT_DATE_INVALID).bail(),
  check('payment_method')
    .exists().withMessage(SALES_VALIDATORS.SETTLEMENT_PAYMENT_METHOD_NOT_EXISTS).bail()
    .notEmpty().withMessage(SALES_VALIDATORS.SETTLEMENT_PAYMENT_METHOD_NOT_EXISTS).bail()
    .isIn(['Efectivo', 'Transferencia', 'Vale despensa', 'Tarjeta']).withMessage(SALES_VALIDATORS.SETTLEMENT_PAYMENT_METHOD_INVALID).bail(),
  check('reference_number')
    .optional({ nullable: true })
    .isString().withMessage(SALES_VALIDATORS.SETTLEMENT_REFERENCE_INVALID).bail()
    .isLength({ max: 100 }).withMessage(SALES_VALIDATORS.SETTLEMENT_REFERENCE_INVALID).bail(),
  check('notes')
    .optional({ nullable: true })
    .isString().withMessage(SALES_VALIDATORS.NOTES_INVALID).bail(),
  (req, res, next) => validateResults(req, res, next)
];

const validateGetAll = [
  ...paginationChecks,
  check('search').optional().isString().trim(),
  check('sales_type').optional().isIn(['Contado', 'Credito']).withMessage('sales_type must be Contado or Credito'),
  ...sortChecks(SORT_WHITELIST),
  (req, res, next) => validateResults(req, res, next)
];

// Búsqueda de ventas a crédito por cobrar, de todas las sucursales (pantalla de Cobros)
const validateSearchCollectible = [
  check('search')
    .exists().withMessage('search is required').bail()
    .isString().trim()
    .isLength({ min: 1, max: 50 }).withMessage('search must be between 1 and 50 characters'),
  (req, res, next) => validateResults(req, res, next)
];

const validateGetRecord = [
  check('id')
    .exists().withMessage(SALES_VALIDATORS.ID_NOT_EXISTS).bail()
    .notEmpty().withMessage(SALES_VALIDATORS.ID_IS_EMPTY).bail()
    .isInt().withMessage(SALES_VALIDATORS.ID_INVALID).bail(),
  (req, res, next) => validateResults(req, res, next)
];

const validateGetByCustomer = [
  check('customer_id')
    .exists().withMessage(SALES_VALIDATORS.CUSTOMER_ID_NOT_EXISTS).bail()
    .notEmpty().withMessage(SALES_VALIDATORS.CUSTOMER_ID_IS_EMPTY).bail()
    .isInt().withMessage(SALES_VALIDATORS.CUSTOMER_ID_INVALID).bail(),
  ...paginationChecks,
  check('search').optional().isString().trim(),
  check('sales_type').optional().isIn(['Contado', 'Credito']).withMessage('sales_type must be Contado or Credito'),
  (req, res, next) => validateResults(req, res, next)
];

const validateGetByBranch = [
  check('branch_id')
    .exists().withMessage(SALES_VALIDATORS.BRANCH_ID_NOT_EXISTS).bail()
    .notEmpty().withMessage(SALES_VALIDATORS.BRANCH_ID_IS_EMPTY).bail()
    .isInt().withMessage(SALES_VALIDATORS.BRANCH_ID_INVALID).bail(),
  ...paginationChecks,
  check('search').optional().isString().trim(),
  check('sales_type').optional().isIn(['Contado', 'Credito']).withMessage('sales_type must be Contado or Credito'),
  ...sortChecks(SORT_WHITELIST),
  (req, res, next) => validateResults(req, res, next)
];

const valiAddRecord = [
  check('branch_id')
    .exists().withMessage(SALES_VALIDATORS.BRANCH_ID_NOT_EXISTS).bail()
    .notEmpty().withMessage(SALES_VALIDATORS.BRANCH_ID_IS_EMPTY).bail()
    .isInt().withMessage(SALES_VALIDATORS.BRANCH_ID_INVALID).bail()
    .toInt(),
  check('customer_id')
    .exists().withMessage(SALES_VALIDATORS.CUSTOMER_ID_NOT_EXISTS).bail()
    .notEmpty().withMessage(SALES_VALIDATORS.CUSTOMER_ID_IS_EMPTY).bail()
    .isInt().withMessage(SALES_VALIDATORS.CUSTOMER_ID_INVALID).bail()
    .toInt(),
  check('customer_address_id')
    .exists().withMessage(SALES_VALIDATORS.CUSTOMER_ADDRESS_ID_NOT_EXISTS).bail()
    .notEmpty().withMessage(SALES_VALIDATORS.CUSTOMER_ADDRESS_ID_IS_EMPTY).bail()
    .isInt().withMessage(SALES_VALIDATORS.CUSTOMER_ADDRESS_ID_INVALID).bail()
    .toInt(),
  check('employee_id')
    .optional({ nullable: true })
    .isInt().withMessage(SALES_VALIDATORS.EMPLOYEE_ID_INVALID).bail()
    .toInt(),
  check('price_list_id')
    .optional({ nullable: true })
    .isInt().withMessage(SALES_VALIDATORS.PRICE_LIST_ID_INVALID).bail()
    .toInt(),
  check('sales_date')
    .exists().withMessage(SALES_VALIDATORS.SALES_DATE_NOT_EXISTS).bail()
    .notEmpty().withMessage(SALES_VALIDATORS.SALES_DATE_IS_EMPTY).bail()
    .isDate().withMessage(SALES_VALIDATORS.SALES_DATE_INVALID).bail(),
  check('sales_type')
    .optional()
    .isIn(['Contado', 'Credito']).withMessage(SALES_VALIDATORS.SALES_TYPE_INVALID).bail(),
  // Venta de contado: con qué se cobró. La póliza carga Caja (efectivo) o Bancos.
  check('payment_method')
    .optional({ nullable: true })
    .isIn(['Efectivo', 'Transferencia', 'Vale despensa', 'Tarjeta']).withMessage(SALES_VALIDATORS.PAYMENT_METHOD_INVALID),
  check('payment_periods')
    .optional({ nullable: true })
    .isIn(['Semanal', 'Quincenal', 'Mensual']).withMessage(SALES_VALIDATORS.PAYMENT_PERIODS_INVALID).bail(),
  check('total_days_term')
    .optional({ nullable: true })
    .isInt({ min: 1 }).withMessage(SALES_VALIDATORS.TOTAL_DAYS_TERM_INVALID).bail()
    .toInt(),
  check('invoice')
    .optional({ nullable: true })
    .isString().withMessage(SALES_VALIDATORS.INVOICE_INVALID).bail()
    .isLength({ max: 50 }).withMessage(SALES_VALIDATORS.INVOICE_TOO_LONG).bail(),
  check('discount_amount')
    .optional()
    .isDecimal({ decimal_digits: '0,2', force_decimal: false }).withMessage(SALES_VALIDATORS.DISCOUNT_AMOUNT_INVALID).bail()
    .custom(val => parseFloat(val) >= 0).withMessage(SALES_VALIDATORS.DISCOUNT_AMOUNT_INVALID),
  check('notes')
    .optional({ nullable: true })
    .isString().withMessage(SALES_VALIDATORS.NOTES_INVALID).bail(),
  check('items')
    .exists().withMessage(SALES_VALIDATORS.ITEMS_NOT_EXISTS).bail()
    .isArray({ min: 1 }).withMessage(SALES_VALIDATORS.ITEMS_INVALID).bail(),
  check('items.*.bar_code')
    .exists().withMessage(SALES_VALIDATORS.ITEM_BAR_CODE_INVALID).bail()
    .notEmpty().withMessage(SALES_VALIDATORS.ITEM_BAR_CODE_INVALID).bail()
    .isString().withMessage(SALES_VALIDATORS.ITEM_BAR_CODE_INVALID).bail()
    .isLength({ max: 100 }).withMessage(SALES_VALIDATORS.ITEM_BAR_CODE_INVALID).bail(),
  check('items.*.qty')
    .isDecimal({ decimal_digits: '0,3', force_decimal: false }).withMessage(SALES_VALIDATORS.ITEM_QTY_INVALID).bail()
    .custom(val => parseFloat(val) > 0).withMessage(SALES_VALIDATORS.ITEM_QTY_INVALID),
  check('items.*.unit_price')
    .isDecimal({ decimal_digits: '0,2', force_decimal: false }).withMessage(SALES_VALIDATORS.ITEM_UNIT_PRICE_INVALID).bail()
    .custom(val => parseFloat(val) >= 0).withMessage(SALES_VALIDATORS.ITEM_UNIT_PRICE_INVALID),
  check('items.*.discount')
    .optional()
    .isDecimal({ decimal_digits: '0,2', force_decimal: false }).withMessage(SALES_VALIDATORS.ITEM_DISCOUNT_INVALID).bail()
    .custom(val => parseFloat(val) >= 0 && parseFloat(val) <= 100).withMessage(SALES_VALIDATORS.ITEM_DISCOUNT_INVALID),
  // El IVA de la venta lo fija el servidor; solo se acepta la tasa del sistema
  check('items.*.tax_rate')
    .optional()
    .isDecimal({ decimal_digits: '0,2', force_decimal: false }).withMessage(SALES_VALIDATORS.ITEM_TAX_RATE_INVALID).bail()
    .custom(val => parseFloat(val) === SALE_TAX_RATE).withMessage(SALES_VALIDATORS.ITEM_TAX_RATE_INVALID),
  check('items.*.notes')
    .optional({ nullable: true })
    .isString().withMessage(SALES_VALIDATORS.ITEM_NOTES_INVALID).bail(),
  check('items.*.campaign_product_id')
    .optional({ nullable: true })
    .isInt({ min: 1 }).withMessage(SALES_VALIDATORS.ITEM_CAMPAIGN_PRODUCT_ID_INVALID).bail()
    .toInt(),
  check('delivery_status')
    .optional()
    .isIn(['Entregado', 'Pendiente']).withMessage(SALES_VALIDATORS.DELIVERY_STATUS_INVALID),
  check('anticipo_amount')
    .optional({ nullable: true })
    .isDecimal({ decimal_digits: '0,2', force_decimal: false }).withMessage(SALES_VALIDATORS.ANTICIPO_AMOUNT_INVALID).bail()
    .custom(val => parseFloat(val) >= 0).withMessage(SALES_VALIDATORS.ANTICIPO_AMOUNT_INVALID),
  check('anticipo_payment_method')
    .if(check('anticipo_amount').custom(v => parseFloat(v) > 0))
    .notEmpty().withMessage(SALES_VALIDATORS.ANTICIPO_PAYMENT_METHOD_REQUIRED).bail()
    .isIn(['Efectivo', 'Transferencia', 'Vale despensa', 'Tarjeta']).withMessage(SALES_VALIDATORS.ANTICIPO_PAYMENT_METHOD_INVALID),
  check('points_redeemed')
    .optional({ nullable: true })
    .isInt({ min: 0 })
    .withMessage('POINTS_REDEEMED_INVALID')
    .bail()
    .toInt(),
  (req, res, next) => validateResults(req, res, next)
];

const valiUpdateRecord = [
  check('id')
    .exists().withMessage(SALES_VALIDATORS.ID_NOT_EXISTS).bail()
    .notEmpty().withMessage(SALES_VALIDATORS.ID_IS_EMPTY).bail()
    .isInt().withMessage(SALES_VALIDATORS.ID_INVALID).bail()
    .toInt(),
  check('invoice')
    .optional({ nullable: true })
    .isString().withMessage(SALES_VALIDATORS.INVOICE_INVALID).bail()
    .isLength({ max: 50 }).withMessage(SALES_VALIDATORS.INVOICE_TOO_LONG).bail(),
  check('notes')
    .optional({ nullable: true })
    .isString().withMessage(SALES_VALIDATORS.NOTES_INVALID).bail(),
  (req, res, next) => validateResults(req, res, next)
];

module.exports = {
  validateGetAll,
  validateGetRecord,
  validateGetByCustomer,
  validateGetByBranch,
  valiAddRecord,
  valiUpdateRecord,
  valiSettleRecord,
  validateSearchCollectible
};
