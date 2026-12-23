-- =============================================================================
-- Datos mínimos para que el job "Anonimizar staging" del CI pruebe anonimizar.sql
-- con más de una fila en las tablas que tienen columnas UNIQUE que el script
-- reescribe (suppliers.tax_id, employees.email). Con la base vacía, un valor
-- fijo repetido en una columna UNIQUE pasa el CI y truena con la copia real.
--
-- Solo para el CI: no lo corras contra ninguna base real.
-- =============================================================================

SET FOREIGN_KEY_CHECKS = 0;

INSERT INTO suppliers (name, tax_id, email, address, postal_code, notes, is_active, created_at, updated_at) VALUES
  ('Proveedor CI Uno', 'AAA010101AA1', 'uno@ci.test', 'Calle 1', '58000', 'Nota uno', 1, NOW(), NOW()),
  ('Proveedor CI Dos', 'BBB010101BB2', 'dos@ci.test', 'Calle 2', '58001', 'Nota dos', 1, NOW(), NOW());

INSERT INTO employees (name, email, hire_date, base_salary, position_id, branch_id, active, created_at, updated_at) VALUES
  ('Empleado CI Uno', 'empleado.uno@ci.test', CURDATE(), 12000.00, 1, 1, 1, NOW(), NOW()),
  ('Empleado CI Dos', 'empleado.dos@ci.test', CURDATE(), 13000.00, 1, 1, 1, NOW(), NOW());

SET FOREIGN_KEY_CHECKS = 1;
