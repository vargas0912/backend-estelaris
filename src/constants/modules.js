const BRANCH = Object.freeze({
  MODULE_NAME: 'branches',
  VIEW_ALL: 'view_branches',
  NAME_ALL: 'Ver sucursales',
  ADD: 'create_branch',
  NAME_ADD: 'Crear sucursal',
  UPDATE: 'update_branch',
  NAME_UPDATE: 'Modificar sucursales',
  DELETE: 'delete_branch',
  NAME_DELETE: 'Eliminar sucursales'
});

const EMPlOYEE = Object.freeze({
  MODULE_NAME: 'employees',
  VIEW_ALL: 'view_employees',
  NAME_ALL: 'Ver empleados',
  VIEW_BY_BRANCH: 'view_employees_by_branch',
  NAME_VIEW_BY_BRANCH: 'Ver empleados por sucursal',
  ADD: 'create_employee',
  NAME_ADD: 'Crear empleados',
  UPDATE: 'update_employee',
  NAME_UPDATE: 'Modificar empleados',
  DELETE: 'delete_employee',
  NAME_DELETE: 'Eliminar empleados',
  GRANT_ACCESS: 'grant_employee_access',
  NAME_GRANT_ACCESS: 'Habilitar acceso de empleado',
  REVOKE_ACCESS: 'revoke_employee_access',
  NAME_REVOKE_ACCESS: 'Revocar acceso de empleado',
  ASSIGN_ACCESS: 'assign_employee_access',
  NAME_ASSIGN_ACCESS: 'Asignar usuario existente a empleado'
});

const PRIVILEGE = Object.freeze({
  MODULE_NAME: 'privileges',
  ADD: 'create_privilege',
  NAME_ADD: 'Crear privilegio',
  UPDATE: 'update_privilege',
  NAME_UPDATE: 'Actualizar privilegio',
  DELETE: 'delete_privilege',
  NAME_DELETE: 'Eliminar privilegio',
  VIEW_USER_PRIVILEGE: 'view_user_privilege',
  NAME_USER_PRIVILEGE: 'Ver usuario - privilegio',
  ADD_USER_PRIVILEGE: 'create_user_privilege',
  NAME_ADD_USER_PRIVILEGE: 'Crear usuario - privilegio',
  DEL_USER_PRIVILEGE: 'delete_user_privilege',
  NAME_DEL_USER_PRIVILEGE: 'Eliminar usuario - privilegio',
  VIEW_MODULE: 'view_module',
  NAME_VIEW_MODULE: 'Ver privilegios por modulo'
});

const USERS = Object.freeze({
  MODULE_NAME: 'users',
  VIEW_ALL: 'view_users',
  NAME_ALL: 'Ver usuarios',
  ADD: 'register_user',
  NAME_ADD: 'Registrar usuarios',
  CREATE_SUPERADMIN: 'create_superadmin',
  NAME_CREATE_SUPERADMIN: 'Crear superadmin',
  UPDATE: 'update_user',
  NAME_UPDATE: 'Modificar usuarios',
  DELETE: 'delete_user',
  NAME_DELETE: 'Eliminar usuarios',
  CHANGE_PASSWORD: 'change_password',
  NAME_CHANGE_PASSWORD: 'Cambiar contraseña propia'
});

const MUNICIPALITIES = Object.freeze({
  MODULE_NAME: 'municipalities',
  VIEW_ALL: 'view_municipality',
  NAME_VIEW: 'Ver municipios',
  VIEW_STATE: 'view_state',
  NAME_VIEW_STATE: 'Ver municipios por estado',
  ADD: 'create_municipality',
  NAME_ADD: 'Crear municipio',
  UPDATE: 'update_municipality',
  NAME_UPDATE: 'Modificar municipio',
  DELETE: 'delete_municipality',
  NAME_DELETE: 'Eliminar municipio'
});

const POSITION = Object.freeze({
  MODULE_NAME: 'positions',
  VIEW_ALL: 'view_positions',
  NAME_ALL: 'Ver puestos',
  ADD: 'create_position',
  NAME_ADD: 'Crear puesto',
  UPDATE: 'update_position',
  NAME_UPDATE: 'Modificar puesto',
  DELETE: 'delete_position',
  NAME_DELETE: 'Eliminar puesto'
});

const PRODUCT_CATEGORY = Object.freeze({
  MODULE_NAME: 'categories',
  VIEW_ALL: 'view_categories',
  NAME_ALL: 'Ver categorías de productos',
  ADD: 'create_category',
  NAME_ADD: 'Crear categoría de producto',
  UPDATE: 'update_category',
  NAME_UPDATE: 'Modificar categoría de producto',
  DELETE: 'delete_category',
  NAME_DELETE: 'Eliminar categoría de producto'
});

const PRODUCT = Object.freeze({
  MODULE_NAME: 'products',
  VIEW_ALL: 'view_products',
  NAME_ALL: 'Ver productos',
  ADD: 'create_product',
  NAME_ADD: 'Crear producto',
  UPDATE: 'update_product',
  NAME_UPDATE: 'Modificar producto',
  DELETE: 'delete_product',
  NAME_DELETE: 'Eliminar producto'
});

const PRODUCT_STOCK = Object.freeze({
  MODULE_NAME: 'productStocks',
  VIEW_ALL: 'view_product_stocks',
  NAME_ALL: 'Ver inventarios y reporte de etiquetas',
  VIEW_BY_PRODUCT: 'view_stocks_by_product',
  NAME_VIEW_BY_PRODUCT: 'Ver inventario por producto',
  VIEW_BY_BRANCH: 'view_stocks_by_branch',
  NAME_VIEW_BY_BRANCH: 'Ver inventario por sucursal',
  ADD: 'create_product_stock',
  NAME_ADD: 'Crear inventario de producto',
  UPDATE: 'update_product_stock',
  NAME_UPDATE: 'Modificar inventario de producto',
  DELETE: 'delete_product_stock',
  NAME_DELETE: 'Eliminar inventario de producto'
});

const PRICE_LIST = Object.freeze({
  MODULE_NAME: 'priceLists',
  VIEW_ALL: 'view_price_lists',
  NAME_ALL: 'Ver listas de precios',
  ADD: 'create_price_list',
  NAME_ADD: 'Crear lista de precios',
  UPDATE: 'update_price_list',
  NAME_UPDATE: 'Modificar lista de precios',
  DELETE: 'delete_price_list',
  NAME_DELETE: 'Eliminar lista de precios'
});

const PRODUCT_PRICE = Object.freeze({
  MODULE_NAME: 'productPrices',
  VIEW_ALL: 'view_product_prices',
  NAME_ALL: 'Ver precios de productos',
  VIEW_BY_PRODUCT: 'view_prices_by_product',
  NAME_VIEW_BY_PRODUCT: 'Ver precios por producto',
  VIEW_BY_PRICE_LIST: 'view_prices_by_price_list',
  NAME_VIEW_BY_PRICE_LIST: 'Ver precios por lista',
  ADD: 'create_product_price',
  NAME_ADD: 'Crear precio de producto',
  UPDATE: 'update_product_price',
  NAME_UPDATE: 'Modificar precio de producto',
  DELETE: 'delete_product_price',
  NAME_DELETE: 'Eliminar precio de producto',
  GENERATE_BY_PRODUCT: 'generate_prices_by_product',
  NAME_GENERATE_BY_PRODUCT: 'Generar precios por producto',
  GENERATE_BY_PRICE_LIST: 'generate_prices_by_price_list',
  NAME_GENERATE_BY_PRICE_LIST: 'Generar precios por lista',
  GENERATE_ALL: 'generate_all_prices',
  NAME_GENERATE_ALL: 'Generar todos los precios',
  RECALCULATE_BY_PRODUCT: 'recalculate_prices_by_product',
  NAME_RECALCULATE_BY_PRODUCT: 'Recalcular precios por producto'
});

const SUPPLIER = Object.freeze({
  MODULE_NAME: 'suppliers',
  VIEW_ALL: 'view_suppliers',
  NAME_ALL: 'Ver proveedores',
  ADD: 'create_supplier',
  NAME_ADD: 'Crear proveedor',
  UPDATE: 'update_supplier',
  NAME_UPDATE: 'Modificar proveedor',
  DELETE: 'delete_supplier',
  NAME_DELETE: 'Eliminar proveedor'
});

const CAMPAIGN = Object.freeze({
  MODULE_NAME: 'campaigns',
  VIEW_ALL: 'view_campaigns',
  NAME_ALL: 'Ver campañas',
  VIEW_ACTIVE: 'view_active_campaigns',
  NAME_VIEW_ACTIVE: 'Ver campañas activas',
  VIEW_BRANCHES: 'view_campaign_branches',
  NAME_VIEW_BRANCHES: 'Ver sucursales de campaña',
  VIEW_STATS: 'view_campaign_stats',
  NAME_VIEW_STATS: 'Ver estadísticas de campaña',
  ADD: 'create_campaign',
  NAME_ADD: 'Crear campaña',
  UPDATE: 'update_campaign',
  NAME_UPDATE: 'Modificar campaña',
  DELETE: 'delete_campaign',
  NAME_DELETE: 'Eliminar campaña',
  ACTIVATE: 'activate_campaign',
  NAME_ACTIVATE: 'Activar campaña',
  DEACTIVATE: 'deactivate_campaign',
  NAME_DEACTIVATE: 'Desactivar campaña',
  MANAGE_BRANCHES: 'manage_campaign_branches',
  NAME_MANAGE_BRANCHES: 'Gestionar sucursales de campaña'
});

const CAMPAIGN_PRODUCT = Object.freeze({
  MODULE_NAME: 'campaignProducts',
  VIEW_ALL: 'view_campaign_products',
  NAME_ALL: 'Ver productos de campaña',
  VIEW_OVERRIDES: 'view_campaign_product_overrides',
  NAME_VIEW_OVERRIDES: 'Ver overrides de sucursal',
  ADD: 'create_campaign_product',
  NAME_ADD: 'Agregar producto a campaña',
  UPDATE: 'update_campaign_product',
  NAME_UPDATE: 'Modificar producto de campaña',
  DELETE: 'delete_campaign_product',
  NAME_DELETE: 'Eliminar producto de campaña',
  MANAGE_OVERRIDES: 'manage_campaign_product_overrides',
  NAME_MANAGE_OVERRIDES: 'Gestionar overrides de producto'
});

const STATES = Object.freeze({
  MODULE_NAME: 'states',
  VIEW_ALL: 'view_all_states',
  NAME_ALL: 'Ver todos los estados'
});

const CUSTOMER = Object.freeze({
  MODULE_NAME: 'customers',
  VIEW_ALL: 'view_customers',
  NAME_ALL: 'Ver clientes',
  VIEW_BY_BRANCH: 'view_customers_by_branch',
  NAME_VIEW_BY_BRANCH: 'Ver clientes por sucursal',
  VIEW_BY_MUNICIPALITY: 'view_customers_by_municipality',
  NAME_VIEW_BY_MUNICIPALITY: 'Ver clientes por municipio',
  ADD: 'create_customer',
  NAME_ADD: 'Crear cliente',
  UPDATE: 'update_customer',
  NAME_UPDATE: 'Modificar cliente',
  DELETE: 'delete_customer',
  NAME_DELETE: 'Eliminar cliente',
  ACTIVATE_PORTAL: 'activate_customer_portal',
  NAME_ACTIVATE_PORTAL: 'Activar portal de cliente'
});

const CUSTOMER_ADDRESS = Object.freeze({
  MODULE_NAME: 'customerAddresses',
  VIEW_ALL: 'view_customer_addresses',
  NAME_ALL: 'Ver direcciones de cliente',
  ADD: 'create_customer_address',
  NAME_ADD: 'Crear dirección',
  UPDATE: 'update_customer_address',
  NAME_UPDATE: 'Modificar dirección',
  DELETE: 'delete_customer_address',
  NAME_DELETE: 'Eliminar dirección'
});

const USER_BRANCH = Object.freeze({
  MODULE_NAME: 'userBranches',
  VIEW_ALL: 'view_user_branches',
  NAME_ALL: 'Ver sucursales de usuario',
  ADD: 'create_user_branch',
  NAME_ADD: 'Asignar sucursal a usuario',
  DELETE: 'delete_user_branch',
  NAME_DELETE: 'Remover sucursal de usuario'
});

const PURCH_PAYMENT = Object.freeze({
  MODULE_NAME: 'purchPayments',
  VIEW_ALL: 'view_purch_payments',
  NAME_ALL: 'Ver pagos de compra',
  ADD: 'create_purch_payment',
  NAME_ADD: 'Registrar pago de compra',
  DELETE: 'delete_purch_payment',
  NAME_DELETE: 'Eliminar pago de compra'
});

const PURCHASE = Object.freeze({
  MODULE_NAME: 'purchases',
  VIEW_ALL: 'view_purchases',
  NAME_ALL: 'Ver compras',
  ADD: 'create_purchase',
  NAME_ADD: 'Registrar compra',
  UPDATE: 'update_purchase',
  NAME_UPDATE: 'Modificar compra',
  CANCEL: 'cancel_purchase',
  NAME_CANCEL: 'Cancelar compra',
  DELETE: 'delete_purchase',
  NAME_DELETE: 'Eliminar compra',
  RECEIVE: 'receive_purchase',
  NAME_RECEIVE: 'Recibir compra',
  VIEW_RPT_STOCK_LABEL: 'view_rpt_stock_label',
  NAME_VIEW_RPT_STOCK_LABEL: 'Ver reporte de etiquetas'
});

const TRANSFER = Object.freeze({
  MODULE_NAME: 'transfers',
  VIEW_ALL: 'view_transfers',
  NAME_ALL: 'Ver transferencias',
  ADD: 'create_transfer',
  NAME_ADD: 'Registrar transferencia',
  UPDATE: 'update_transfer',
  NAME_UPDATE: 'Modificar transferencia',
  DISPATCH: 'dispatch_transfer',
  NAME_DISPATCH: 'Despachar transferencia',
  RECEIVE: 'receive_transfer',
  NAME_RECEIVE: 'Recibir transferencia',
  DELETE: 'delete_transfer',
  NAME_DELETE: 'Eliminar transferencia',
  CUSTOM_DATE: 'set_custom_transfer_date',
  NAME_CUSTOM_DATE: 'Definir fecha libre en transferencias'
});

const SALE = Object.freeze({
  MODULE_NAME: 'sales',
  VIEW_ALL: 'view_sales',
  NAME_ALL: 'Ver ventas',
  ADD: 'create_sale',
  NAME_ADD: 'Registrar venta',
  UPDATE: 'update_sale',
  NAME_UPDATE: 'Modificar venta',
  CANCEL: 'cancel_sale',
  NAME_CANCEL: 'Cancelar venta',
  DELETE: 'delete_sale',
  NAME_DELETE: 'Eliminar venta',
  VIEW_OVERDUE: 'view_overdue_sales',
  NAME_VIEW_OVERDUE: 'Ver ventas morosas',
  SETTLE: 'settle_sale',
  NAME_SETTLE: 'Liquidar venta (pronto pago)',
  VIEW_SETTLEMENTS: 'view_sale_settlements',
  NAME_VIEW_SETTLEMENTS: 'Ver liquidaciones anticipadas',
  CUSTOM_DATE: 'set_custom_sale_date',
  NAME_CUSTOM_DATE: 'Definir fecha libre en ventas'
});

const SALE_PAYMENT = Object.freeze({
  MODULE_NAME: 'salePayments',
  VIEW_ALL: 'view_sale_payments',
  NAME_ALL: 'Ver cobros de venta',
  ADD: 'create_sale_payment',
  NAME_ADD: 'Registrar cobro de venta',
  DELETE: 'delete_sale_payment',
  NAME_DELETE: 'Eliminar cobro de venta',
  CUSTOM_DATE: 'set_custom_payment_date',
  NAME_CUSTOM_DATE: 'Definir fecha libre en cobros y liquidaciones'
});

const SALE_DELIVERY = Object.freeze({
  MODULE_NAME: 'saleDeliveries',
  VIEW_ALL: 'view_sale_deliveries',
  NAME_ALL: 'Ver entregas de venta',
  ADD: 'create_sale_delivery',
  NAME_ADD: 'Crear entrega de venta',
  UPDATE: 'update_sale_delivery',
  NAME_UPDATE: 'Actualizar entrega de venta',
  DELETE: 'delete_sale_delivery',
  NAME_DELETE: 'Eliminar entrega de venta'
});

const DRIVER = Object.freeze({
  MODULE_NAME: 'driver',
  VIEW_DELIVERIES: 'view_driver_deliveries',
  NAME_VIEW_DELIVERIES: 'Ver mis entregas',
  UPDATE_DELIVERY: 'update_driver_delivery',
  NAME_UPDATE_DELIVERY: 'Actualizar entrega asignada'
});

const COMPANY_INFO = Object.freeze({
  MODULE_NAME: 'companyInfo',
  VIEW: 'view_company_info',
  NAME_VIEW: 'Ver información fiscal de la empresa',
  UPDATE: 'update_company_info',
  NAME_UPDATE: 'Modificar información fiscal de la empresa'
});

const SYSTEM_SETTINGS = Object.freeze({
  MODULE_NAME: 'systemSettings',
  VIEW_ALL: 'view_system_settings',
  NAME_ALL: 'Ver configuraciones del sistema',
  UPDATE: 'update_system_setting',
  NAME_UPDATE: 'Modificar configuración del sistema'
});

const TICKET_CONFIGS = Object.freeze({
  MODULE_NAME: 'ticketConfigs',
  VIEW: 'view_ticket_configs',
  NAME_VIEW: 'Ver configuración de tickets',
  UPDATE: 'update_ticket_config',
  NAME_UPDATE: 'Modificar configuración de tickets'
});

const DASHBOARD = Object.freeze({
  MODULE_NAME: 'dashboard',
  VIEW: 'view_dashboard',
  NAME_VIEW: 'Ver dashboard de ventas'
});

const EXPENSE_TYPE = Object.freeze({
  MODULE_NAME: 'expense-types',
  VIEW_ALL: 'view_expense_types',
  NAME_ALL: 'Ver tipos de gastos',
  ADD: 'create_expense_type',
  NAME_ADD: 'Crear tipo de gasto',
  UPDATE: 'update_expense_type',
  NAME_UPDATE: 'Modificar tipo de gasto',
  DELETE: 'delete_expense_type',
  NAME_DELETE: 'Eliminar tipo de gasto'
});

const EXPENSE = Object.freeze({
  MODULE_NAME: 'expenses',
  VIEW_ALL: 'view_expenses',
  NAME_ALL: 'Ver gastos',
  VIEW_BY_BRANCH: 'view_expenses_by_branch',
  NAME_VIEW_BY_BRANCH: 'Ver gastos por sucursal',
  ADD: 'create_expense',
  NAME_ADD: 'Registrar gasto',
  UPDATE: 'update_expense',
  NAME_UPDATE: 'Modificar gasto',
  DELETE: 'delete_expense',
  NAME_DELETE: 'Eliminar gasto',
  CUSTOM_DATE: 'set_custom_expense_date',
  NAME_CUSTOM_DATE: 'Definir fecha libre en gastos'
});

const ACCOUNTING_ACCOUNT = Object.freeze({
  MODULE_NAME: 'accounting-accounts',
  VIEW_ALL: 'view_accounting_accounts',
  NAME_ALL: 'Ver catálogo de cuentas contables',
  VIEW_TREE: 'view_accounting_accounts_tree',
  NAME_VIEW_TREE: 'Ver árbol de catálogo de cuentas',
  ADD: 'create_accounting_account',
  NAME_ADD: 'Crear cuenta contable',
  UPDATE: 'update_accounting_account',
  NAME_UPDATE: 'Modificar cuenta contable',
  DELETE: 'delete_accounting_account',
  NAME_DELETE: 'Eliminar cuenta contable'
});

const ACCOUNTING_PERIOD = Object.freeze({
  MODULE_NAME: 'accounting-periods',
  VIEW_ALL: 'view_accounting_periods',
  NAME_ALL: 'Ver períodos contables',
  ADD: 'create_accounting_period',
  NAME_ADD: 'Crear período contable',
  CLOSE: 'close_accounting_period',
  NAME_CLOSE: 'Cerrar período contable',
  REOPEN: 'reopen_accounting_period',
  NAME_REOPEN: 'Reabrir período contable',
  LOCK: 'lock_accounting_period',
  NAME_LOCK: 'Bloquear período contable'
});

const ACCOUNTING_VOUCHER = Object.freeze({
  MODULE_NAME: 'accounting-vouchers',
  VIEW_ALL: 'view_accounting_vouchers',
  NAME_ALL: 'Ver pólizas contables',
  ADD: 'create_accounting_voucher',
  NAME_ADD: 'Crear póliza contable',
  UPDATE: 'update_accounting_voucher',
  NAME_UPDATE: 'Modificar póliza contable',
  APPLY: 'apply_accounting_voucher',
  NAME_APPLY: 'Aplicar póliza contable',
  CANCEL: 'cancel_accounting_voucher',
  NAME_CANCEL: 'Cancelar póliza contable',
  DELETE: 'delete_accounting_voucher',
  NAME_DELETE: 'Eliminar póliza contable'
});

const ACCOUNTING_REPORT = Object.freeze({
  MODULE_NAME: 'accounting-reports',
  VIEW_ALL: 'view_accounting_reports',
  NAME_ALL: 'Ver reportes contables'
});

const LOYALTY = Object.freeze({
  MODULE_NAME: 'loyaltyPoints',
  VIEW_CONFIG: 'view_loyalty_config',
  NAME_VIEW_CONFIG: 'Ver configuración de lealtad',
  CREATE_CONFIG: 'create_loyalty_config',
  NAME_CREATE_CONFIG: 'Crear configuración de lealtad',
  EDIT_CONFIG: 'edit_loyalty_config',
  NAME_EDIT_CONFIG: 'Modificar configuración de lealtad',
  VIEW_POINTS: 'view_loyalty_points',
  NAME_VIEW_POINTS: 'Ver puntos de clientes',
  ADJUST_POINTS: 'adjust_loyalty_points',
  NAME_ADJUST_POINTS: 'Ajustar puntos de clientes'
});

const STOCK_MOVEMENT = Object.freeze({
  MODULE_NAME: 'stockMovements',
  VIEW_BY_PRODUCT: 'view_stock_movements_by_product',
  NAME_VIEW_BY_PRODUCT: 'Ver movimientos de inventario por producto'
});

const REPORTS = Object.freeze({
  MODULE_NAME: 'reports',
  VIEW_DAILY_MOVEMENT: 'view_daily_movement',
  NAME_DAILY_MOVEMENT: 'Ver reporte diario de movimientos',
  VIEW_ACCOUNTS_RECEIVABLE: 'view_accounts_receivable',
  NAME_ACCOUNTS_RECEIVABLE: 'Ver reporte de cuentas por cobrar',
  VIEW_INVENTORY: 'view_inventory',
  NAME_INVENTORY: 'Ver reporte de inventario'
});

const PAYROLL = Object.freeze({
  MODULE_NAME: 'payroll',
  VIEW_ALL: 'view_payroll',
  NAME_ALL: 'Ver nómina',
  ADD: 'create_payroll',
  NAME_ADD: 'Registrar período de nómina',
  APPROVE: 'approve_payroll',
  NAME_APPROVE: 'Aprobar y pagar nómina',
  DELETE: 'delete_payroll',
  NAME_DELETE: 'Eliminar período de nómina'
});

const EMPLOYEE_LOAN = Object.freeze({
  MODULE_NAME: 'employeeLoans',
  VIEW_ALL: 'view_employee_loans',
  NAME_ALL: 'Ver préstamos de empleados',
  ADD: 'create_employee_loan',
  NAME_ADD: 'Registrar préstamo de empleado',
  APPROVE: 'approve_employee_loan',
  NAME_APPROVE: 'Aprobar préstamo de empleado',
  DELETE: 'delete_employee_loan',
  NAME_DELETE: 'Eliminar préstamo de empleado'
});

const EMPLOYEE_VACATION = Object.freeze({
  MODULE_NAME: 'employeeVacations',
  VIEW_ALL: 'view_employee_vacations',
  NAME_ALL: 'Ver solicitudes de vacaciones',
  ADD: 'create_employee_vacation',
  NAME_ADD: 'Registrar solicitud de vacaciones',
  APPROVE: 'approve_employee_vacation',
  NAME_APPROVE: 'Aprobar/rechazar vacaciones',
  DELETE: 'delete_employee_vacation',
  NAME_DELETE: 'Eliminar solicitud de vacaciones'
});

const ME = Object.freeze({
  MODULE_NAME: 'me',
  VIEW_PROFILE: 'view_me_profile',
  NAME_VIEW_PROFILE: 'Ver perfil propio',
  VIEW_PAYROLL: 'view_me_payroll',
  NAME_VIEW_PAYROLL: 'Ver recibos de nómina propios',
  VIEW_VACATIONS: 'view_me_vacations',
  NAME_VIEW_VACATIONS: 'Ver solicitudes de vacaciones propias',
  REQUEST_VACATION: 'request_vacation',
  NAME_REQUEST_VACATION: 'Solicitar vacaciones',
  VIEW_LOANS: 'view_me_loans',
  NAME_VIEW_LOANS: 'Ver préstamos propios',
  REQUEST_LOAN: 'request_loan',
  NAME_REQUEST_LOAN: 'Solicitar préstamo'
});

const PRIVILEGE_TEMPLATE = Object.freeze({
  MODULE_NAME: 'privilegeTemplates',
  VIEW: 'view_privilege_template',
  NAME_VIEW: 'Ver plantillas de privilegios',
  ADD: 'create_privilege_template',
  NAME_ADD: 'Crear plantillas de privilegios',
  UPDATE: 'update_privilege_template',
  NAME_UPDATE: 'Modificar plantillas de privilegios',
  DELETE: 'delete_privilege_template',
  NAME_DELETE: 'Eliminar plantillas de privilegios',
  APPLY: 'apply_privilege_template',
  NAME_APPLY: 'Aplicar plantilla de privilegios a usuario',
  SYNC: 'sync_privilege_template',
  NAME_SYNC: 'Sincronizar plantilla de privilegios con usuarios'
});

const NOTIFICATION = Object.freeze({
  MODULE_NAME: 'notifications',
  CREATE: 'create_notification',
  NAME_CREATE: 'Crear y administrar notificaciones'
});

module.exports = {
  ME,
  PRIVILEGE_TEMPLATE,
  NOTIFICATION,
  BRANCH,
  EMPlOYEE,
  PRIVILEGE,
  USERS,
  MUNICIPALITIES,
  POSITION,
  PRODUCT_CATEGORY,
  PRODUCT,
  PRODUCT_STOCK,
  PRICE_LIST,
  PRODUCT_PRICE,
  SUPPLIER,
  CAMPAIGN,
  CAMPAIGN_PRODUCT,
  STATES,
  CUSTOMER,
  CUSTOMER_ADDRESS,
  USER_BRANCH,
  PURCHASE,
  PURCH_PAYMENT,
  TRANSFER,
  SALE,
  SALE_PAYMENT,
  SALE_DELIVERY,
  DRIVER,
  COMPANY_INFO,
  SYSTEM_SETTINGS,
  TICKET_CONFIGS,
  DASHBOARD,
  EXPENSE_TYPE,
  EXPENSE,
  ACCOUNTING_ACCOUNT,
  ACCOUNTING_PERIOD,
  ACCOUNTING_VOUCHER,
  ACCOUNTING_REPORT,
  LOYALTY,
  REPORTS,
  STOCK_MOVEMENT,
  PAYROLL,
  EMPLOYEE_LOAN,
  EMPLOYEE_VACATION
};
