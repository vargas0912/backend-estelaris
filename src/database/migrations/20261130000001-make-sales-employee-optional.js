'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.changeColumn('sales', 'employee_id', {
      type: Sequelize.INTEGER,
      allowNull: true
    });
  },

  async down(queryInterface, Sequelize) {
    // MySQL without strict mode would silently turn NULL into 0, so stop first.
    const [rows] = await queryInterface.sequelize.query(
      'SELECT COUNT(*) AS total FROM sales WHERE employee_id IS NULL'
    );
    if (Number(rows[0].total) > 0) {
      throw new Error(`Cannot revert: ${rows[0].total} sales have no employee_id. Assign one first.`);
    }

    await queryInterface.changeColumn('sales', 'employee_id', {
      type: Sequelize.INTEGER,
      allowNull: false
    });
  }
};
