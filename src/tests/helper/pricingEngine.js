/**
 * Recibir una compra recalcula los precios en segundo plano: services/purchases.js
 * llama a updatePricesFromPurchase sin await para no hacer esperar al usuario.
 * En las pruebas eso es una carrera: el recálculo puede terminar antes o después
 * de que la prueba lea o fije precios.
 *
 * trackPricing envuelve el módulo real para que la prueba pueda esperar a que
 * termine cada recálculo pendiente. No cambia lo que calcula ni el código de
 * producción. Uso, al inicio del archivo de prueba:
 *
 *   jest.mock('../services/productPricing', () =>
 *     require('./helper/pricingEngine').trackPricing(jest.requireActual('../services/productPricing')))
 *   const { waitForPriceRecalculation } = require('../services/productPricing')
 */
const trackPricing = (actual) => {
  const pending = new Set();

  const updatePricesFromPurchase = (...args) => {
    const run = actual.updatePricesFromPurchase(...args);
    // Se espera a que termine, falle o no; el error lo sigue atrapando quien llama
    const settled = run.then(() => {}, () => {});
    pending.add(settled);
    settled.then(() => pending.delete(settled));
    return run;
  };

  const waitForPriceRecalculation = async () => {
    while (pending.size) {
      await Promise.all([...pending]);
    }
  };

  return { ...actual, updatePricesFromPurchase, waitForPriceRecalculation };
};

module.exports = { trackPricing };
