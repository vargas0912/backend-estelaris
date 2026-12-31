const express = require('express');
const router = express.Router();

const {
  validateGetAll,
  validateGetRecord,
  validateGetByCustomer,
  validateGetByBranch,
  valiAddRecord,
  valiUpdateRecord,
  valiSettleRecord,
  validateSearchCollectible
} = require('../validators/sales');

const authMidleware = require('../middlewares/session');
const checkRol = require('../middlewares/rol');
const { readLimiter, writeLimiter, deleteLimiter, searchLimiter } = require('../middlewares/rateLimiters');

const {
  getRecords,
  getRecord,
  getRecordsByCustomer,
  getRecordsByBranch,
  getOverdueRecords,
  addRecord,
  updateRecord,
  cancelRecord,
  deleteRecord,
  settleRecord,
  getSettlementRecords,
  getCollectibleRecords
} = require('../controllers/sales');

const { getActiveRecords: getActivePriceListRecords } = require('../controllers/priceLists');
const { SALE, SALE_PAYMENT } = require('../constants/modules');
const { ROLE } = require('../constants/roles');
const branchScope = require('../middlewares/branchScope');
const customDateGuard = require('../middlewares/customDateGuard');

/**
 * @openapi
 * /sales:
 *    get:
 *      tags:
 *        - sales
 *      summary: Lista de ventas
 *      description: Filtrada por sucursal activa (branchScope). Incluye customer, detalles e installments.
 *      security:
 *        - bearerAuth: []
 *        - branchHeader: []
 *      parameters:
 *        - in: query
 *          name: page
 *          schema:
 *            type: integer
 *            minimum: 1
 *            default: 1
 *          description: Número de página
 *        - in: query
 *          name: limit
 *          schema:
 *            type: integer
 *            minimum: 1
 *            maximum: 100
 *            default: 20
 *          description: Registros por página
 *        - in: query
 *          name: search
 *          schema:
 *            type: string
 *          description: Texto para filtrar resultados
 *        - in: query
 *          name: sales_type
 *          schema:
 *            type: string
 *            enum: [Contado, Credito]
 *          description: Filtrar por tipo de venta (opcional)
 *      responses:
 *        '200':
 *          description: Lista de ventas paginada
 *          content:
 *            application/json:
 *              schema:
 *                type: object
 *                properties:
 *                  sales:
 *                    type: array
 *                    items:
 *                      $ref: '#/components/schemas/sales'
 *                  pagination:
 *                    $ref: '#/components/schemas/pagination'
 */
router.get('/', [
  readLimiter,
  authMidleware,
  branchScope,
  validateGetAll,
  checkRol([ROLE.USER, ROLE.ADMIN], SALE.VIEW_ALL)
], getRecords);

/**
 * @openapi
 * /sales/customer/{customer_id}:
 *    get:
 *      tags:
 *        - sales
 *      summary: Ventas por cliente
 *      security:
 *        - bearerAuth: []
 *      parameters:
 *      - name: customer_id
 *        in: path
 *        required: true
 *        schema:
 *          type: number
 *      - in: query
 *        name: page
 *        schema:
 *          type: integer
 *          minimum: 1
 *          default: 1
 *        description: Número de página
 *      - in: query
 *        name: limit
 *        schema:
 *          type: integer
 *          minimum: 1
 *          maximum: 100
 *          default: 20
 *        description: Registros por página
 *      - in: query
 *        name: search
 *        schema:
 *          type: string
 *        description: Texto para filtrar resultados
 *      - in: query
 *        name: sales_type
 *        schema:
 *          type: string
 *          enum: [Contado, Credito]
 *        description: Filtrar por tipo de venta
 *      responses:
 *        '200':
 *          description: Lista de ventas del cliente paginada
 *          content:
 *            application/json:
 *              schema:
 *                type: object
 *                properties:
 *                  sales:
 *                    type: array
 *                    items:
 *                      $ref: '#/components/schemas/sales'
 *                  pagination:
 *                    $ref: '#/components/schemas/pagination'
 */
router.get('/customer/:customer_id', [
  searchLimiter,
  authMidleware,
  validateGetByCustomer,
  checkRol([ROLE.USER, ROLE.ADMIN], SALE.VIEW_ALL)
], getRecordsByCustomer);

/**
 * @openapi
 * /sales/branch/{branch_id}:
 *    get:
 *      tags:
 *        - sales
 *      summary: Ventas por sucursal
 *      security:
 *        - bearerAuth: []
 *      parameters:
 *      - name: branch_id
 *        in: path
 *        required: true
 *        schema:
 *          type: number
 *      - in: query
 *        name: page
 *        schema:
 *          type: integer
 *          minimum: 1
 *          default: 1
 *        description: Número de página
 *      - in: query
 *        name: limit
 *        schema:
 *          type: integer
 *          minimum: 1
 *          maximum: 100
 *          default: 20
 *        description: Registros por página
 *      - in: query
 *        name: search
 *        schema:
 *          type: string
 *        description: Texto para filtrar resultados
 *      responses:
 *        '200':
 *          description: Lista de ventas de la sucursal paginada
 *          content:
 *            application/json:
 *              schema:
 *                type: object
 *                properties:
 *                  sales:
 *                    type: array
 *                    items:
 *                      $ref: '#/components/schemas/sales'
 *                  pagination:
 *                    $ref: '#/components/schemas/pagination'
 */
router.get('/branch/:branch_id', [
  searchLimiter,
  authMidleware,
  branchScope,
  validateGetByBranch,
  checkRol([ROLE.USER, ROLE.ADMIN], SALE.VIEW_ALL)
], getRecordsByBranch);

/**
 * @openapi
 * /sales/overdue:
 *    get:
 *      tags:
 *        - sales
 *      summary: Ventas morosas
 *      description: Ventas a crédito con fecha de vencimiento pasada y status Pendiente
 *      security:
 *        - bearerAuth: []
 *      parameters:
 *        - in: query
 *          name: page
 *          schema:
 *            type: integer
 *            minimum: 1
 *            default: 1
 *          description: Número de página
 *        - in: query
 *          name: limit
 *          schema:
 *            type: integer
 *            minimum: 1
 *            maximum: 100
 *            default: 20
 *          description: Registros por página
 *        - in: query
 *          name: search
 *          schema:
 *            type: string
 *          description: Texto para filtrar resultados
 *      responses:
 *        '200':
 *          description: Lista de ventas morosas paginada
 *          content:
 *            application/json:
 *              schema:
 *                type: object
 *                properties:
 *                  sales:
 *                    type: array
 *                    items:
 *                      $ref: '#/components/schemas/sales'
 *                  pagination:
 *                    $ref: '#/components/schemas/pagination'
 */
router.get('/overdue', [
  readLimiter,
  authMidleware,
  validateGetAll,
  checkRol([ROLE.USER, ROLE.ADMIN], SALE.VIEW_OVERDUE)
], getOverdueRecords);

/**
 * @openapi
 * /sales/settlements:
 *    get:
 *      tags:
 *        - sales
 *      summary: Ventas liquidadas anticipadamente
 *      description: |
 *        Lista paginada de ventas a crédito que fueron liquidadas con pronto pago
 *        (settlement_discount IS NOT NULL). Incluye tanto liquidaciones con descuento
 *        como las realizadas al precio completo (settlement_discount = 0).
 *        Ordenadas por updated_at DESC.
 *      security:
 *        - bearerAuth: []
 *      parameters:
 *        - in: query
 *          name: page
 *          schema:
 *            type: integer
 *            minimum: 1
 *            default: 1
 *          description: Número de página
 *        - in: query
 *          name: limit
 *          schema:
 *            type: integer
 *            minimum: 1
 *            maximum: 100
 *            default: 20
 *          description: Registros por página
 *        - in: query
 *          name: search
 *          schema:
 *            type: string
 *          description: Texto para filtrar por ticket
 *      responses:
 *        '200':
 *          description: Lista de ventas liquidadas paginada
 *          content:
 *            application/json:
 *              schema:
 *                type: object
 *                properties:
 *                  sales:
 *                    type: array
 *                    items:
 *                      $ref: '#/components/schemas/sales'
 *                  pagination:
 *                    $ref: '#/components/schemas/pagination'
 *        '403':
 *          description: Sin privilegio view_sale_settlements
 *          content:
 *            application/json:
 *              schema:
 *                $ref: '#/components/schemas/ForbiddenError'
 */
router.get('/settlements', [
  readLimiter,
  authMidleware,
  validateGetAll,
  checkRol([ROLE.USER, ROLE.ADMIN], SALE.VIEW_SETTLEMENTS)
], getSettlementRecords);

/**
 * @openapi
 * /sales/collectible:
 *    get:
 *      tags:
 *        - sales
 *      summary: Buscar ventas a crédito por cobrar en todas las sucursales
 *      description: Búsqueda por folio para la pantalla de Cobros. Regresa hasta 20 ventas a crédito con estado Pendiente de cualquier sucursal, porque un cliente puede comprar en una sucursal y abonar en otra.
 *      security:
 *        - bearerAuth: []
 *      parameters:
 *        - in: query
 *          name: search
 *          required: true
 *          schema:
 *            type: string
 *          description: Texto del folio
 *      responses:
 *        '200':
 *          description: Ventas encontradas
 *          content:
 *            application/json:
 *              schema:
 *                type: object
 *                properties:
 *                  sales:
 *                    type: array
 *                    items:
 *                      $ref: '#/components/schemas/sales'
 *        '400':
 *          description: Falta search
 *        '403':
 *          description: Sin privilegio view_sales
 *          content:
 *            application/json:
 *              schema:
 *                $ref: '#/components/schemas/ForbiddenError'
 */
router.get('/collectible', [
  readLimiter,
  authMidleware,
  validateSearchCollectible,
  checkRol([ROLE.USER, ROLE.ADMIN], SALE.VIEW_ALL)
], getCollectibleRecords);

/**
 * @openapi
 * /sales/price-lists:
 *    get:
 *      tags:
 *        - sales
 *      summary: Listas de precios activas para registrar ventas
 *      description: Devuelve solo las listas de precios activas, ordenadas por prioridad, para el formulario de ventas. Requiere create_sale (no requiere view_price_lists). Sin paginacion ni filtros.
 *      security:
 *        - bearerAuth: []
 *      responses:
 *        '200':
 *          description: Listas de precios activas ordenadas por prioridad
 *          content:
 *            application/json:
 *              schema:
 *                type: object
 *                properties:
 *                  priceLists:
 *                    type: array
 *                    items:
 *                      $ref: '#/components/schemas/priceLists'
 *        '401':
 *          description: Sin sesion
 *        '403':
 *          description: Sin privilegio create_sale
 *          content:
 *            application/json:
 *              schema:
 *                $ref: '#/components/schemas/ForbiddenError'
 */
router.get('/price-lists', [
  readLimiter,
  authMidleware,
  checkRol([ROLE.USER, ROLE.ADMIN], SALE.ADD)
], getActivePriceListRecords);

/**
 * @openapi
 * /sales/{id}:
 *    get:
 *      tags:
 *        - sales
 *      summary: Venta por id
 *      security:
 *        - bearerAuth: []
 *      parameters:
 *      - name: id
 *        in: path
 *        required: true
 *        schema:
 *          type: number
 *      responses:
 *        '200':
 *          description: Objeto de la venta con detalles e installments
 *          content:
 *            application/json:
 *              schema:
 *                $ref: '#/components/schemas/sales'
 *        '404':
 *          description: Venta no encontrada
 */
router.get('/:id', [
  readLimiter,
  authMidleware,
  validateGetRecord,
  checkRol([ROLE.USER, ROLE.ADMIN], SALE.VIEW_ALL)
], getRecord);

/**
 * @openapi
 * /sales:
 *    post:
 *      tags:
 *        - sales
 *      summary: Crear venta
 *      description: |
 *        Crea venta con encabezado y detalle en transacción atómica.
 *        Contado: status=Pagado, due_payment=0.
 *        Crédito: genera installments automáticamente sobre el saldo remanente (total - anticipo_amount).
 *        Si anticipo_amount > 0 se registra automáticamente un pago con notes='Anticipo'.
 *        Si anticipo_amount = total, la venta queda como status=Pagado sin cuotas.
 *        Decrementa stock y genera stockMovements.
 *        El campo `ticket` es auto-generado con formato {PREFIX}-{YY}-{SALE_ID} (ej. MTY-26-000042) y no se envía en el request.
 *      security:
 *        - bearerAuth: []
 *        - branchHeader: []
 *      requestBody:
 *        required: true
 *        content:
 *          application/json:
 *            schema:
 *              type: object
 *              required:
 *                - branch_id
 *                - customer_id
 *                - customer_address_id
 *                - sales_date
 *                - items
 *              properties:
 *                branch_id:
 *                  type: integer
 *                customer_id:
 *                  type: integer
 *                customer_address_id:
 *                  type: integer
 *                employee_id:
 *                  type: integer
 *                  nullable: true
 *                  description: Vendedor (opcional). El responsable de la venta es el usuario autenticado.
 *                price_list_id:
 *                  type: integer
 *                  nullable: true
 *                sales_date:
 *                  type: string
 *                  format: date
 *                  description: Debe ser hoy (zona del sistema) salvo superadmin o privilegio set_custom_sale_date; si no, 403.
 *                sales_type:
 *                  type: string
 *                  enum: [Contado, Credito]
 *                  default: Contado
 *                payment_method:
 *                  type: string
 *                  enum: [Efectivo, Transferencia, Vale despensa, Tarjeta]
 *                  nullable: true
 *                  description: Solo contado. La póliza carga Caja con efectivo o sin método, y Bancos con los demás. En crédito se ignora.
 *                payment_periods:
 *                  type: string
 *                  enum: [Semanal, Quincenal, Mensual]
 *                  description: Solo para crédito
 *                total_days_term:
 *                  type: integer
 *                  description: Plazo total en días (solo crédito)
 *                discount_amount:
 *                  type: number
 *                  format: decimal
 *                  default: 0
 *                  description: Descuento global en pesos. No puede pasar del subtotal; reduce el IVA en proporción.
 *                anticipo_amount:
 *                  type: number
 *                  format: decimal
 *                  default: 0
 *                  description: Pago inicial al crear venta a crédito. Reduce el saldo financiado. Puede ser 0.
 *                anticipo_payment_method:
 *                  type: string
 *                  enum: [Efectivo, Transferencia, Vale despensa, Tarjeta]
 *                  description: Requerido cuando anticipo_amount > 0.
 *                invoice:
 *                  type: string
 *                  maxLength: 50
 *                notes:
 *                  type: string
 *                delivery_status:
 *                  type: string
 *                  enum: [Entregado, Pendiente]
 *                  default: Pendiente
 *                  description: Entregado=cliente retira en tienda. Pendiente=requiere envío posterior via saleDeliveries.
 *                items:
 *                  type: array
 *                  minItems: 1
 *                  items:
 *                    type: object
 *                    required:
 *                      - product_id
 *                      - qty
 *                      - unit_price
 *                    properties:
 *                      product_id:
 *                        type: string
 *                        maxLength: 20
 *                      qty:
 *                        type: number
 *                      unit_price:
 *                        type: number
 *                      discount:
 *                        type: number
 *                        default: 0
 *                      tax_rate:
 *                        type: number
 *                        default: 16
 *                        description: La fija el servidor (16). Si se manda otra tasa, 400. unit_price ya incluye IVA y no se suma al total
 *                      purch_id:
 *                        type: integer
 *                        nullable: true
 *                      notes:
 *                        type: string
 *      responses:
 *        '200':
 *          description: Venta creada correctamente
 *          content:
 *            application/json:
 *              schema:
 *                type: object
 *                properties:
 *                  sale:
 *                    $ref: '#/components/schemas/sales'
 *        '400':
 *          description: Datos inválidos, entidad no encontrada, descuento global mayor al subtotal (DISCOUNT_EXCEEDS_SUBTOTAL) o anticipo más puntos mayor al total (ANTICIPO_AND_POINTS_EXCEED_TOTAL)
 *        '403':
 *          description: Fecha distinta de hoy sin privilegio (DATE_GUARD_CONFLICT)
 *        '422':
 *          description: Stock insuficiente
 */
router.post('/', [
  writeLimiter,
  authMidleware,
  branchScope,
  valiAddRecord,
  checkRol([ROLE.USER, ROLE.ADMIN], SALE.ADD),
  customDateGuard({ field: 'sales_date', privilege: SALE.CUSTOM_DATE })
], addRecord);

/**
 * @openapi
 * /sales/{id}:
 *    put:
 *      tags:
 *        - sales
 *      summary: Actualizar venta (solo invoice y notes). El campo ticket es de solo lectura.
 *      security:
 *        - bearerAuth: []
 *      parameters:
 *      - name: id
 *        in: path
 *        required: true
 *        schema:
 *          type: number
 *      responses:
 *        '200':
 *          description: Venta actualizada
 *          content:
 *            application/json:
 *              schema:
 *                $ref: '#/components/schemas/sales'
 */
router.put('/:id', [
  writeLimiter,
  authMidleware,
  valiUpdateRecord,
  checkRol([ROLE.USER, ROLE.ADMIN], SALE.UPDATE)
], updateRecord);

/**
 * @openapi
 * /sales/{id}/settle:
 *    put:
 *      tags:
 *        - sales
 *      summary: Liquidar venta a crédito anticipadamente (pronto pago)
 *      description: |
 *        Cierra una venta a crédito Pendiente en una transacción atómica al monto negociado.
 *        Requiere privilege settle_sale y header X-Branch-ID.
 *        Marca todos los installments pendientes como Pagado al valor nominal.
 *        Crea un pago de tipo Liquidacion con el monto negociado.
 *        Calcula settlement_discount = due_payment - settlement_amount.
 *        Un settlement_amount igual a due_payment resulta en settlement_discount = 0 (válido).
 *        Genera póliza contable vía accountingEngine de forma asíncrona.
 *      security:
 *        - bearerAuth: []
 *        - branchHeader: []
 *      parameters:
 *      - name: id
 *        in: path
 *        required: true
 *        schema:
 *          type: integer
 *      requestBody:
 *        required: true
 *        content:
 *          application/json:
 *            schema:
 *              type: object
 *              required:
 *                - settlement_amount
 *                - payment_date
 *                - payment_method
 *              properties:
 *                settlement_amount:
 *                  type: number
 *                  format: decimal
 *                  description: Monto negociado de liquidación. Debe ser mayor a 0 y <= due_payment.
 *                payment_date:
 *                  type: string
 *                  format: date
 *                payment_method:
 *                  type: string
 *                  enum: [Efectivo, Transferencia, Vale despensa, Tarjeta]
 *                reference_number:
 *                  type: string
 *                  maxLength: 100
 *                  nullable: true
 *                notes:
 *                  type: string
 *                  nullable: true
 *      responses:
 *        '200':
 *          description: Venta liquidada. settlement_discount refleja el monto descontado (0 si se pagó precio completo).
 *          content:
 *            application/json:
 *              schema:
 *                type: object
 *                properties:
 *                  sale:
 *                    $ref: '#/components/schemas/sales'
 *        '400':
 *          description: Datos inválidos, venta no es crédito, no está Pendiente, o monto fuera de rango
 *        '403':
 *          description: Sin privilegio settle_sale, o payment_date distinta de hoy sin set_custom_payment_date. Si es por la fecha, responde el mensaje de conflicto de fechas y notifica a los superadmins y al usuario
 *          content:
 *            application/json:
 *              schema:
 *                $ref: '#/components/schemas/ForbiddenError'
 *        '500':
 *          description: Falla al validar la fecha (ERROR_DATE_GUARD)
 *          content:
 *            application/json:
 *              schema:
 *                $ref: '#/components/schemas/ServerError'
 *        '404':
 *          description: Venta no encontrada
 */
router.put('/:id/settle', [
  writeLimiter,
  authMidleware,
  branchScope,
  valiSettleRecord,
  checkRol([ROLE.USER, ROLE.ADMIN], SALE.SETTLE),
  customDateGuard({ field: 'payment_date', privilege: SALE_PAYMENT.CUSTOM_DATE })
], settleRecord);

/**
 * @openapi
 * /sales/{id}/cancel:
 *    put:
 *      tags:
 *        - sales
 *      summary: Cancelar venta
 *      description: Revierte stock y cancela installments pendientes
 *      security:
 *        - bearerAuth: []
 *      parameters:
 *      - name: id
 *        in: path
 *        required: true
 *        schema:
 *          type: number
 *      responses:
 *        '200':
 *          description: Venta cancelada
 */
router.put('/:id/cancel', [
  writeLimiter,
  authMidleware,
  validateGetRecord,
  checkRol([ROLE.USER, ROLE.ADMIN], SALE.CANCEL)
], cancelRecord);

/**
 * @openapi
 * /sales/{id}:
 *    delete:
 *      tags:
 *        - sales
 *      summary: Eliminar venta
 *      description: Soft delete, solo si status es Pendiente y sin pagos activos
 *      security:
 *        - bearerAuth: []
 *      parameters:
 *      - name: id
 *        in: path
 *        required: true
 *        schema:
 *          type: number
 *      responses:
 *        '200':
 *          description: Venta eliminada
 */
router.delete('/:id', [
  deleteLimiter,
  authMidleware,
  validateGetRecord,
  checkRol([ROLE.USER, ROLE.ADMIN], SALE.DELETE)
], deleteRecord);

module.exports = router;
