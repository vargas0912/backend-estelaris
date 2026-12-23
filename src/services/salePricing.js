const { Op } = require('sequelize');
const {
  campaigns: Campaigns,
  campaignProducts: CampaignProducts,
  campaignProductBranches: CampaignProductBranches,
  branches: Branches,
  products: Products,
  productPrices: ProductPrices,
  priceLists: PriceLists
} = require('../models');

/** Diferencia máxima aceptada entre el precio de la pantalla y el del servidor. */
const PRICE_TOLERANCE = 0.005;
const SALE_PRICE_CHECK_MODES = ['off', 'enforce'];

/**
 * enforce (por defecto): el servidor calcula el precio de cada línea y rechaza la venta
 * si no coincide con el que mandó la pantalla. off: guarda lo que mande la pantalla,
 * como antes. Se lee en cada llamada para que los tests puedan cambiarlo.
 */
const salePriceCheckMode = () => {
  const value = String(process.env.SALE_PRICE_CHECK || '').toLowerCase();
  return SALE_PRICE_CHECK_MODES.includes(value) ? value : 'enforce';
};

const toNumber = (value) => (value === null || value === undefined ? null : parseFloat(value));
const round2 = (value) => parseFloat(Number(value).toFixed(2));

/**
 * Descuento de campaña vigente para cada producto en una sucursal.
 *
 * Reglas (las mismas que usaba la pantalla de ventas):
 * - Solo campañas activas y dentro de su rango de fechas.
 * - Una campaña sin sucursales aplica a todas; con sucursales, solo a las suyas.
 * - Si un producto está en varias campañas gana la de mayor prioridad
 *   (prioridad nula al final, id menor como desempate).
 * - Si la sucursal tiene un descuento propio (override) para ese producto de campaña,
 *   ese es el que vale, sin importar quién haga la venta.
 *
 * @param {number} branchId
 * @param {{ productIds?: string[] }} [options] Limita el resultado a estos productos.
 * @returns {Promise<Array<{
 *   campaign_product_id: number, campaign_id: number, campaign_name: string, product_id: string,
 *   discount_type: 'percentage'|'fixed_price', discount_value: number,
 *   max_quantity: number|null, sold_quantity: number
 * }>>}
 */
const getCampaignDiscountsForBranch = async (branchId, { productIds } = {}) => {
  const now = new Date();
  const productWhere = productIds ? { product_id: productIds } : undefined;

  const active = await Campaigns.findAll({
    where: {
      is_active: true,
      start_date: { [Op.lte]: now },
      end_date: { [Op.gte]: now }
    },
    attributes: ['id', 'name', 'priority'],
    include: [
      {
        model: CampaignProducts,
        as: 'campaignProducts',
        separate: true,
        where: productWhere,
        attributes: ['id', 'campaign_id', 'product_id', 'discount_type', 'discount_value', 'max_quantity', 'sold_quantity']
      },
      {
        model: Branches,
        as: 'branches',
        through: { attributes: [] },
        attributes: ['id']
      }
    ]
  });

  const sorted = [...active].sort(
    (a, b) => (b.priority ?? -1) - (a.priority ?? -1) || a.id - b.id
  );

  const byProduct = new Map();
  for (const campaign of sorted) {
    const branchIds = (campaign.branches || []).map(b => Number(b.id));
    if (branchIds.length > 0 && !branchIds.includes(Number(branchId))) continue;

    for (const cp of campaign.campaignProducts || []) {
      if (byProduct.has(cp.product_id)) continue;
      byProduct.set(cp.product_id, {
        campaign_product_id: cp.id,
        campaign_id: campaign.id,
        campaign_name: campaign.name,
        product_id: cp.product_id,
        discount_type: cp.discount_type,
        discount_value: parseFloat(cp.discount_value),
        max_quantity: cp.max_quantity,
        sold_quantity: Number(cp.sold_quantity) || 0
      });
    }
  }

  const chosen = [...byProduct.values()];
  if (chosen.length === 0) return [];

  const overrides = await CampaignProductBranches.findAll({
    where: {
      branch_id: branchId,
      campaign_product_id: chosen.map(c => c.campaign_product_id)
    },
    attributes: ['campaign_product_id', 'discount_value_override']
  });
  const overrideMap = new Map(
    overrides.map(o => [o.campaign_product_id, parseFloat(o.discount_value_override)])
  );

  return chosen.map(c => (
    overrideMap.has(c.campaign_product_id)
      ? { ...c, discount_value: overrideMap.get(c.campaign_product_id) }
      : c
  ));
};

/**
 * % de descuento equivalente al descuento de campaña sobre un precio.
 * fixed_price: el producto se vende a ese precio fijo.
 */
const campaignDiscountPct = (discountType, discountValue, unitPrice) => {
  if (discountType === 'percentage') return discountValue;
  if (unitPrice <= 0) return 0;
  return Math.max(0, ((unitPrice - discountValue) / unitPrice) * 100);
};

/**
 * Precio unitario y % de descuento de cada línea, con las mismas reglas que la pantalla de ventas:
 * - Crédito: precio de crédito (o el base si no tiene), sin lista de precios.
 * - Contado sin lista: precio base, sin descuento.
 * - Contado con lista: precio base con el % de la lista, si el producto está en esa lista;
 *   si el producto no tiene precio base, el precio de la lista sin % adicional.
 * - Campaña vigente en la sucursal: su descuento reemplaza al de la lista.
 *
 * @param {{ branchId: number, salesType: string, priceListId?: number|null,
 *           lines: Array<{ product_id: string }> }} params
 * @returns {Promise<Array<{ unit_price: number, discount: number, campaign_product_id: number|null }>>}
 */
const computeSaleLinePrices = async ({ branchId, salesType, priceListId, lines }) => {
  const productIds = [...new Set(lines.map(l => l.product_id))];
  const isCredit = salesType === 'Credito';
  const listId = !isCredit && priceListId ? Number(priceListId) : null;

  const [productRows, listPrices, priceList, campaignRows] = await Promise.all([
    Products.findAll({ where: { id: productIds }, attributes: ['id', 'base_price', 'credit_price'] }),
    listId
      ? ProductPrices.findAll({
        where: { product_id: productIds, price_list_id: listId },
        attributes: ['product_id', 'price', 'min_quantity']
      })
      : [],
    listId ? PriceLists.findByPk(listId, { attributes: ['id', 'discount_percent'] }) : null,
    getCampaignDiscountsForBranch(branchId, { productIds })
  ]);

  const productMap = new Map(productRows.map(p => [p.id, p]));
  const campaignMap = new Map(campaignRows.map(c => [c.product_id, c]));
  const listPct = toNumber(priceList?.discount_percent) ?? 0;

  return lines.map(({ product_id: productId }) => {
    const product = productMap.get(productId);
    const base = toNumber(product?.base_price);
    let unitPrice;
    let discount = 0;

    if (isCredit) {
      unitPrice = toNumber(product?.credit_price) ?? base ?? 0;
    } else if (!listId) {
      unitPrice = base ?? 0;
    } else {
      const entry = listPrices
        .filter(p => p.product_id === productId)
        .sort((a, b) => Number(b.min_quantity) - Number(a.min_quantity))[0];
      if (!entry) {
        unitPrice = base ?? 0;
      } else if (base !== null) {
        unitPrice = base;
        discount = listPct;
      } else {
        unitPrice = toNumber(entry.price);
      }
    }

    const campaign = campaignMap.get(productId);
    if (!campaign) return { unit_price: unitPrice, discount, campaign_product_id: null };

    const pct = campaignDiscountPct(campaign.discount_type, campaign.discount_value, unitPrice || base || 0);
    return {
      unit_price: unitPrice,
      discount: round2(pct),
      campaign_product_id: campaign.campaign_product_id
    };
  });
};

/** ¿El precio y el descuento que mandó la pantalla son los del servidor? */
const linePriceMatches = (sent, expected) => (
  Math.abs(parseFloat(sent.unit_price) - expected.unit_price) < PRICE_TOLERANCE &&
  Math.abs(parseFloat(sent.discount || 0) - expected.discount) < PRICE_TOLERANCE
);

module.exports = {
  getCampaignDiscountsForBranch,
  computeSaleLinePrices,
  campaignDiscountPct,
  linePriceMatches,
  salePriceCheckMode
};
