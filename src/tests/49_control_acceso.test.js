const request = require('supertest');
const server = require('../../app');
const { privileges } = require('../models/index');
const { expenseCreate, expenseUpdate } = require('./helper/helperData');
const { saleCustomerCreate, saleAddressCreate, purchaseForSaleStock, saleCreateCredito, saleUpdate } = require('./helper/salesData');
const { paymentCreate } = require('./helper/salePaymentsData');

/**
 * Control de acceso en la API.
 *
 * Roles y privilegios:
 *   1. Un admin no puede crear un superadmin por /auth/register
 *   2. Nadie puede asignar un privilegio que no tiene (a sí mismo ni a otro)
 *   3. Copiar privilegios de otro usuario no puede dar privilegios que quien copia no tiene
 *   4. Aplicar una plantilla no puede dar privilegios que quien la aplica no tiene
 *   5. Nadie puede asignar (ni asignarse) una sucursal a la que no tiene acceso
 *
 * Sucursales: un admin asignado solo a la sucursal 2 no puede tocar ventas, abonos,
 * gastos ni compras de la sucursal 1, ni pedir listas de la sucursal 1 por la URL.
 * Consultar una venta de otra sucursal sí se permite, porque la cobranza es entre sucursales.
 */

const api = request(server.app);
const OWN_BRANCH = 2;
const OTHER_BRANCH = 1;

let superToken = '';
const admin = { id: null, token: '' };
let targetUserId = null;

let customerId = null;
let addressId = null;
let saleId = null;
let paymentId = null;
let expenseId = null;
let purchaseId = null;
let stockPurchaseId = null;

const asSuper = (req, branch = OTHER_BRANCH) => req.auth(superToken, { type: 'bearer' }).set('x-branch-id', String(branch));
const asAdmin = (req, branch = OWN_BRANCH) => req.auth(admin.token, { type: 'bearer' }).set('x-branch-id', String(branch));

const privilegeId = async(codename) => {
  const row = await privileges.findOne({ where: { codename }, raw: true });
  return row.id;
};

const grant = async(userId, codename) => {
  await asSuper(api.post('/api/privileges/user'))
    .send({ user_id: userId, privilege_id: await privilegeId(codename) })
    .expect(200);
};

const ADMIN_PRIVILEGES = [
  'register_user',
  'create_user_privilege',
  'apply_privilege_template',
  'create_user_branch',
  'assign_employee_access',
  'view_sales', 'create_sale', 'update_sale', 'cancel_sale', 'delete_sale', 'set_custom_sale_date',
  'view_sale_payments', 'delete_sale_payment',
  'view_expenses', 'view_expenses_by_branch', 'update_expense', 'delete_expense', 'set_custom_expense_date',
  'view_purchases', 'create_purchase', 'update_purchase', 'cancel_purchase', 'delete_purchase', 'receive_purchase',
  'view_product_stocks'
];

const expectRecordDenied = (response) => {
  expect(response.status).toBe(403);
  expect(response.body.code).toBe('RECORD_BRANCH_ACCESS_DENIED');
};

const expectBranchDenied = (response) => {
  expect(response.status).toBe(403);
  expect(response.body.code).toBe('BRANCH_ACCESS_DENIED');
};

describe('[CONTROL DE ACCESO] Roles, privilegios y sucursales', () => {
  beforeAll(async() => {
    const login = await api
      .post('/api/auth/login')
      .send({ email: 'superadmin@estelaris.com', password: 'Admin123' })
      .expect(200);
    superToken = login.body.sesion.token;

    // Admin asignado solo a la sucursal 2
    const reg = await asSuper(api.post('/api/auth/register'))
      .send({ name: 'Admin Acceso', email: 'admin.acceso@test.com', role: 'admin', password: 'Test1234' })
      .expect(200);
    admin.id = reg.body.user.user.id;

    const target = await asSuper(api.post('/api/auth/register'))
      .send({ name: 'Usuario Destino Acceso', email: 'destino.acceso@test.com', role: 'user', password: 'Test1234' })
      .expect(200);
    targetUserId = target.body.user.user.id;

    for (const codename of ADMIN_PRIVILEGES) {
      await grant(admin.id, codename);
    }

    await asSuper(api.post('/api/userBranches')).send({ user_id: admin.id, branch_id: OWN_BRANCH }).expect(200);

    const adminLogin = await api
      .post('/api/auth/login')
      .send({ email: 'admin.acceso@test.com', password: 'Test1234' })
      .expect(200);
    admin.token = adminLogin.body.sesion.token;

    // Registros de la sucursal 1, creados por el superadmin
    const customer = await asSuper(api.post('/api/customers'))
      .send({ ...saleCustomerCreate, name: 'Cliente Acceso', email: 'cliente.acceso@test.com' })
      .expect(200);
    customerId = customer.body.customer.id;

    const address = await asSuper(api.post('/api/customer-addresses'))
      .send(saleAddressCreate(customerId))
      .expect(200);
    addressId = address.body.address.id;

    const stockPurchase = await asSuper(api.post('/api/purchases')).send(purchaseForSaleStock).expect(200);
    stockPurchaseId = stockPurchase.body.purchase.id;
    await asSuper(api.patch(`/api/purchases/${stockPurchaseId}/receive`)).expect(200);

    const sale = await asSuper(api.post('/api/sales'))
      .send(saleCreateCredito(customerId, addressId, stockPurchaseId))
      .expect(200);
    saleId = sale.body.sale.id;

    const payment = await asSuper(api.post('/api/sale-payments')).send(paymentCreate(saleId)).expect(200);
    paymentId = payment.body.payment.id;

    const expense = await asSuper(api.post('/api/expenses')).send(expenseCreate).expect(200);
    expenseId = expense.body.expense.id;

    const purchase = await asSuper(api.post('/api/purchases'))
      .send({ ...purchaseForSaleStock, items: [{ product_id: 'TEST-001', qty: 1, unit_price: 10.00, discount: 0, tax_rate: 0 }] })
      .expect(200);
    purchaseId = purchase.body.purchase.id;
  });

  describe('Roles y privilegios', () => {
    test('1. Admin no puede crear un superadmin por /auth/register. Expect 403', async() => {
      const response = await asAdmin(api.post('/api/auth/register'))
        .send({ name: 'Super Falso', email: 'super.falso@test.com', role: 'superadmin', password: 'Test1234' });

      expect(response.status).toBe(403);
      expect(response.body.code).toBe('FORBIDDEN_CANNOT_CREATE_SUPERADMIN');
    });

    test('2. Admin sí puede crear un usuario normal. Expect 200', async() => {
      await asAdmin(api.post('/api/auth/register'))
        .send({ name: 'Usuario Normal', email: 'usuario.normal.acceso@test.com', role: 'user', password: 'Test1234' })
        .expect(200);
    });

    test('3. Admin no puede darse un privilegio que no tiene. Expect 403', async() => {
      const response = await asAdmin(api.post('/api/privileges/user'))
        .send({ user_id: admin.id, privilege_id: await privilegeId('delete_user') });

      expect(response.status).toBe(403);
      expect(response.body.code).toBe('FORBIDDEN_CANNOT_GRANT_UNOWNED_PRIVILEGES');
    });

    test('4. Admin no puede dar a otro un privilegio que no tiene. Expect 403', async() => {
      const response = await asAdmin(api.post('/api/privileges/user'))
        .send({ user_id: targetUserId, privilege_id: await privilegeId('delete_user') });

      expect(response.status).toBe(403);
      expect(response.body.code).toBe('FORBIDDEN_CANNOT_GRANT_UNOWNED_PRIVILEGES');
    });

    test('5. Admin sí puede dar a otro un privilegio que tiene. Expect 200', async() => {
      await asAdmin(api.post('/api/privileges/user'))
        .send({ user_id: targetUserId, privilege_id: await privilegeId('view_sales') })
        .expect(200);
    });

    test('6. Copiar de un usuario con privilegios que el admin no tiene. Expect 403', async() => {
      // El superadmin le da al usuario destino un privilegio que el admin no tiene
      await grant(targetUserId, 'delete_user');

      const response = await asAdmin(api.post('/api/privileges/user/from-template'))
        .send({ user_id: admin.id, template_user_id: targetUserId });

      expect(response.status).toBe(403);
      expect(response.body.code).toBe('FORBIDDEN_CANNOT_GRANT_UNOWNED_PRIVILEGES');
    });

    test('7. Aplicar una plantilla con privilegios que el admin no tiene. Expect 403', async() => {
      const template = await asSuper(api.post('/api/privilege-templates'))
        .send({ name: 'Plantilla Acceso', privileges: [await privilegeId('delete_user')] })
        .expect(201);

      const response = await asAdmin(api.post(`/api/privilege-templates/${template.body.template.id}/apply`))
        .send({ user_id: admin.id, mode: 'merge' });

      expect(response.status).toBe(403);
      expect(response.body.code).toBe('FORBIDDEN_CANNOT_GRANT_UNOWNED_PRIVILEGES');
    });

    test('8. Admin no puede asignarse una sucursal que no tiene. Expect 403', async() => {
      const response = await asAdmin(api.post('/api/userBranches'))
        .send({ user_id: admin.id, branch_id: OTHER_BRANCH });

      expect(response.status).toBe(403);
      expect(response.body.code).toBe('FORBIDDEN_CANNOT_ASSIGN_UNOWNED_BRANCH');
    });

    test('9. Admin sí puede asignar a otro una sucursal que tiene. Expect 200', async() => {
      await asAdmin(api.post('/api/userBranches'))
        .send({ user_id: targetUserId, branch_id: OWN_BRANCH })
        .expect(200);
    });
  });

  describe('Acceso de empleados', () => {
    test('9b. Admin no puede ligarse a un empleado dándose privilegios que no tiene. Expect 403', async() => {
      const employee = await asSuper(api.post('/api/employees'))
        .send({
          name: 'Empleado Acceso',
          email: 'empleado.acceso@test.com',
          phone: '8181234567',
          hire_date: '2026-01-15',
          position_id: 1,
          branch_id: OTHER_BRANCH,
          active: true
        })
        .expect(200);

      const response = await asAdmin(api.post(`/api/employees/${employee.body.employee.id}/assign-access`))
        .send({ user_id: admin.id, privileges: ['delete_user'] });

      expect(response.status).toBe(403);
      expect(response.body.code).toBe('FORBIDDEN_CANNOT_GRANT_UNOWNED_PRIVILEGES');
    });
  });

  describe('Ventas', () => {
    test('10. Consultar una venta de otra sucursal se permite (cobranza). Expect 200', async() => {
      await asAdmin(api.get(`/api/sales/${saleId}`)).expect(200);
    });

    test('10b. Cobros encuentra por folio una venta a crédito de otra sucursal. Expect 200', async() => {
      const sale = await asSuper(api.get(`/api/sales/${saleId}`)).expect(200);
      const response = await asAdmin(api.get('/api/sales/collectible'))
        .query({ search: sale.body.sale.ticket })
        .expect(200);

      const found = response.body.sales.find(s => s.id === saleId);
      expect(found).toBeDefined();
      expect(found.branch_id).toBe(OTHER_BRANCH);
      expect(response.body.sales.every(s => s.sales_type === 'Credito' && s.status === 'Pendiente')).toBe(true);
    });

    test('10c. Cobros sin texto de búsqueda. Expect 400', async() => {
      await asAdmin(api.get('/api/sales/collectible')).expect(400);
    });

    test('11. Listar ventas de otra sucursal por la URL. Expect 403', async() => {
      expectBranchDenied(await asAdmin(api.get(`/api/sales/branch/${OTHER_BRANCH}`)));
    });

    test('12. Listar ventas de su sucursal por la URL. Expect 200', async() => {
      await asAdmin(api.get(`/api/sales/branch/${OWN_BRANCH}`)).expect(200);
    });

    test('13. Vender con la sucursal de otra en el cuerpo. Expect 403', async() => {
      expectBranchDenied(await asAdmin(api.post('/api/sales'))
        .send(saleCreateCredito(customerId, addressId, stockPurchaseId)));
    });

    test('14. Modificar, cancelar o borrar una venta de otra sucursal. Expect 403', async() => {
      expectRecordDenied(await asAdmin(api.put(`/api/sales/${saleId}`)).send(saleUpdate));
      expectRecordDenied(await asAdmin(api.put(`/api/sales/${saleId}/cancel`)));
      expectRecordDenied(await asAdmin(api.delete(`/api/sales/${saleId}`)));
    });
  });

  describe('Abonos', () => {
    test('15. Ver o borrar un abono de otra sucursal. Expect 403', async() => {
      expectRecordDenied(await asAdmin(api.get(`/api/sale-payments/${paymentId}`)));
      expectRecordDenied(await asAdmin(api.delete(`/api/sale-payments/${paymentId}`)));
    });

    test('16. La lista de abonos no trae abonos de otra sucursal. Expect 200', async() => {
      const response = await asAdmin(api.get('/api/sale-payments?limit=100')).expect(200);
      expect(response.body.payments.every(p => p.branch_id === OWN_BRANCH)).toBe(true);
    });

    test('17. El superadmin sigue viendo el abono. Expect 200', async() => {
      await asSuper(api.get(`/api/sale-payments/${paymentId}`)).expect(200);
    });
  });

  describe('Gastos', () => {
    test('18. Ver, modificar o borrar un gasto de otra sucursal. Expect 403', async() => {
      expectRecordDenied(await asAdmin(api.get(`/api/expenses/${expenseId}`)));
      expectRecordDenied(await asAdmin(api.put(`/api/expenses/${expenseId}`)).send(expenseUpdate));
      expectRecordDenied(await asAdmin(api.delete(`/api/expenses/${expenseId}`)));
    });

    test('19. Listar gastos de otra sucursal por la URL. Expect 403', async() => {
      expectBranchDenied(await asAdmin(api.get(`/api/expenses/branch/${OTHER_BRANCH}`)));
    });

    test('20. La lista general de gastos no trae gastos de otra sucursal. Expect 200', async() => {
      const response = await asAdmin(api.get('/api/expenses?limit=100')).expect(200);
      expect(response.body.expenses.every(e => e.branch_id === OWN_BRANCH)).toBe(true);
    });

    test('21. El superadmin sigue viendo el gasto. Expect 200', async() => {
      await asSuper(api.get(`/api/expenses/${expenseId}`)).expect(200);
    });
  });

  describe('Compras e inventario', () => {
    test('22. Ver, modificar, cancelar, borrar o recibir una compra de otra sucursal. Expect 403', async() => {
      expectRecordDenied(await asAdmin(api.get(`/api/purchases/${purchaseId}`)));
      expectRecordDenied(await asAdmin(api.put(`/api/purchases/${purchaseId}`)).send({ notes: 'cambio' }));
      expectRecordDenied(await asAdmin(api.put(`/api/purchases/${purchaseId}/cancel`)));
      expectRecordDenied(await asAdmin(api.patch(`/api/purchases/${purchaseId}/receive`)));
      expectRecordDenied(await asAdmin(api.delete(`/api/purchases/${purchaseId}`)));
    });

    test('23. Registrar una compra para otra sucursal. Expect 403', async() => {
      expectBranchDenied(await asAdmin(api.post('/api/purchases')).send(purchaseForSaleStock));
    });

    test('24. Listar compras o existencias de otra sucursal por la URL. Expect 403', async() => {
      expectBranchDenied(await asAdmin(api.get(`/api/purchases/branch/${OTHER_BRANCH}`)));
      expectBranchDenied(await asAdmin(api.get(`/api/productStocks/branch/${OTHER_BRANCH}`)));
    });

    test('25. Listar compras y existencias de su sucursal. Expect 200', async() => {
      await asAdmin(api.get(`/api/purchases/branch/${OWN_BRANCH}`)).expect(200);
      await asAdmin(api.get(`/api/productStocks/branch/${OWN_BRANCH}`)).expect(200);
    });

    test('26. Compras por proveedor no trae compras de otra sucursal. Expect 200', async() => {
      const response = await asAdmin(api.get('/api/purchases/supplier/1?limit=100')).expect(200);
      expect(response.body.purchases.every(p => p.branch_id === OWN_BRANCH)).toBe(true);
    });

    test('27. El superadmin sigue viendo y recibiendo la compra. Expect 200', async() => {
      await asSuper(api.get(`/api/purchases/${purchaseId}`)).expect(200);
      await asSuper(api.patch(`/api/purchases/${purchaseId}/receive`)).expect(200);
    });
  });
});
