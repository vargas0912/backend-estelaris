const request = require('supertest');
const server = require('../../app');
const {
  campaigns, campaignProducts, campaignBranches, campaignProductBranches,
  privileges, userprivileges, users
} = require('../models/index');

const api = request(server.app);

const cashier = {
  name: 'Cajero Campañas',
  email: 'cajero.campanas@test.com',
  role: 'user',
  password: 'Cajero1234'
};

let superToken = '';
let cashierToken = '';

const inRange = () => {
  const start = new Date();
  start.setDate(start.getDate() - 1);
  const end = new Date();
  end.setDate(end.getDate() + 30);
  return { start_date: start, end_date: end };
};

const discountsFor = (token, branchId) => api
  .get(`/api/campaigns/active/sale-discounts?branch_id=${branchId}`)
  .auth(token, { type: 'bearer' });

const findProduct = (body, productId) => body.data.find(d => d.product_id === productId);

describe('[CAMPAIGNS] descuentos de campaña para vender en una sucursal', () => {
  let globalCampaign;
  let branchOnlyCampaign;
  let globalCp;

  beforeAll(async () => {
    const login = await api
      .post('/api/auth/login')
      .send({ email: 'superadmin@estelaris.com', password: 'Admin123' })
      .expect(200);
    superToken = login.body.sesion.token;

    await api.post('/api/auth/register').auth(superToken, { type: 'bearer' }).send(cashier).expect(200);
    const cashierUser = await users.findOne({ where: { email: cashier.email } });
    // El cajero solo ve campañas activas: no tiene permiso de ver los descuentos por sucursal
    const viewActive = await privileges.findOne({ where: { codename: 'view_active_campaigns' } });
    await userprivileges.create({ user_id: cashierUser.id, privilege_id: viewActive.id });
    const cashierLogin = await api
      .post('/api/auth/login')
      .send({ email: cashier.email, password: cashier.password })
      .expect(200);
    cashierToken = cashierLogin.body.sesion.token;

    // Prioridad alta para no chocar con las campañas de otras pruebas
    globalCampaign = await campaigns.create({
      name: 'Campaña global venta', is_active: true, priority: 900, ...inRange()
    });
    globalCp = await campaignProducts.create({
      campaign_id: globalCampaign.id,
      product_id: 'TEST-002',
      discount_type: 'percentage',
      discount_value: 10,
      sold_quantity: 0
    });
    await campaignProductBranches.create({
      campaign_product_id: globalCp.id, branch_id: 1, discount_value_override: 25
    });

    // Campaña de otra sucursal, con más prioridad: no debe aplicar en la sucursal 1
    branchOnlyCampaign = await campaigns.create({
      name: 'Campaña sucursal 2', is_active: true, priority: 950, ...inRange()
    });
    await campaignProducts.create({
      campaign_id: branchOnlyCampaign.id,
      product_id: 'TEST-002',
      discount_type: 'fixed_price',
      discount_value: 50,
      sold_quantity: 0
    });
    await campaignBranches.create({ campaign_id: branchOnlyCampaign.id, branch_id: 2 });
  });

  afterAll(async () => {
    await campaigns.update({ is_active: false }, {
      where: { id: [globalCampaign.id, branchOnlyCampaign.id] }
    });
  });

  test('el descuento propio de la sucursal aplica aunque el cajero no pueda ver esos descuentos', async () => {
    const res = await discountsFor(cashierToken, 1).expect(200);
    const line = findProduct(res.body, 'TEST-002');

    expect(line).toMatchObject({
      campaign_product_id: globalCp.id,
      campaign_id: globalCampaign.id,
      discount_type: 'percentage',
      discount_value: 25
    });
  });

  test('el superadmin ve el mismo descuento que el cajero', async () => {
    const asCashier = await discountsFor(cashierToken, 1).expect(200);
    const asSuper = await discountsFor(superToken, 1).expect(200);

    expect(findProduct(asSuper.body, 'TEST-002')).toEqual(findProduct(asCashier.body, 'TEST-002'));
  });

  test('sin descuento propio se usa el de la campaña; una campaña de otra sucursal no aplica', async () => {
    const res = await discountsFor(superToken, 3).expect(200);
    const line = findProduct(res.body, 'TEST-002');

    expect(line.campaign_id).toBe(globalCampaign.id);
    expect(line.discount_value).toBe(10);
  });

  test('en la sucursal de la campaña con más prioridad, gana esa campaña', async () => {
    const res = await discountsFor(superToken, 2).expect(200);
    const line = findProduct(res.body, 'TEST-002');

    expect(line.campaign_id).toBe(branchOnlyCampaign.id);
    expect(line).toMatchObject({ discount_type: 'fixed_price', discount_value: 50 });
  });

  test('pide la sucursal', async () => {
    await api
      .get('/api/campaigns/active/sale-discounts')
      .auth(superToken, { type: 'bearer' })
      .expect(400);
  });

  test('sin sesión responde 401', async () => {
    await api.get('/api/campaigns/active/sale-discounts?branch_id=1').expect(401);
  });
});
