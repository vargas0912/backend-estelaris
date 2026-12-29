'use strict';

/**
 * Método de pago de la venta de contado. La póliza lo usa para cargar Caja (efectivo)
 * o Bancos (transferencia, tarjeta, vale). Las ventas a crédito lo dejan en null: cada
 * abono guarda su propio método. Las ventas anteriores quedan en null y su póliza
 * sigue yendo a Caja, como hasta ahora.
 */
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('sales', 'payment_method', {
      type: Sequelize.ENUM('Efectivo', 'Transferencia', 'Vale despensa', 'Tarjeta'),
      allowNull: true,
      defaultValue: null,
      after: 'sales_type'
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('sales', 'payment_method');
  }
};
