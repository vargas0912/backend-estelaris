-- =============================================================================
-- Anonimiza una COPIA de producción para usarla en staging.
--
-- Se corre DESPUÉS de importar el dump de producción en la base de staging.
-- Reemplaza los datos personales (clientes, empleados, contactos de proveedores,
-- usuarios) y los montos de nómina y préstamos por valores de prueba. Los conteos,
-- productos, inventario, ventas y contabilidad se quedan igual, para que staging
-- se comporte como producción.
--
-- Protecciones:
--   1. Solo corre si el nombre de la base contiene "staging". Contra la base de
--      producción se detiene antes de cambiar nada.
--   2. Exige @staging_password_hash: el hash bcrypt de la contraseña única que
--      tendrán todos los usuarios en staging. El hash no vive en este repo.
--   3. Todo va en una transacción: si algo falla, no queda a medias.
--
-- Uso (el cliente mysql se detiene en el primer error):
--   HASH=$(node -e "console.log(require('bcryptjs').hashSync(process.argv[1], 10))" "$STAGING_PASSWORD")
--   mysql -u <usuario> -p estelaris_staging \
--     -e "SET @staging_password_hash='$HASH'; SOURCE scripts/staging/anonimizar.sql;"
--
-- Si se agrega una tabla nueva con datos personales, agrégala aquí.
-- =============================================================================

DROP PROCEDURE IF EXISTS staging_guard;

DELIMITER //
CREATE PROCEDURE staging_guard()
BEGIN
  IF DATABASE() IS NULL OR DATABASE() NOT LIKE '%staging%' THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'ALTO: anonimizar.sql solo corre en una base cuyo nombre contenga "staging".';
  END IF;
  IF @staging_password_hash IS NULL OR @staging_password_hash NOT LIKE '$2%' THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'ALTO: falta @staging_password_hash (hash bcrypt de la contraseña de staging).';
  END IF;
END //
DELIMITER ;

CALL staging_guard();
DROP PROCEDURE IF EXISTS staging_guard;

START TRANSACTION;

-- Clientes ---------------------------------------------------------------------
UPDATE customers SET
  name            = CONCAT('Cliente ', id),
  email           = CONCAT('cliente', id, '@staging.test'),
  phone           = IF(phone IS NULL, NULL, '5550000000'),
  mobile          = IF(mobile IS NULL, NULL, '5550000000'),
  tax_id          = IF(tax_id IS NULL, NULL, 'XAXX010101000'),
  billing_address = IF(billing_address IS NULL, NULL, 'Domicilio de prueba'),
  notes           = NULL;

UPDATE customer_addresses SET
  street       = CONCAT('Calle de prueba ', id),
  neighborhood = IF(neighborhood IS NULL, NULL, 'Colonia de prueba'),
  postal_code  = IF(postal_code IS NULL, NULL, '00000'),
  notes        = NULL;


UPDATE point_transactions SET notes = NULL;

-- Empleados, nómina y préstamos ---------------------------------------------------
UPDATE employees SET
  name        = CONCAT('Empleado ', id),
  email       = CONCAT('empleado', id, '@staging.test'),
  phone       = IF(phone IS NULL, NULL, '5550000000'),
  base_salary = 10000.00;

UPDATE employee_vacations SET reason = NULL;

UPDATE employee_loans SET
  amount             = 1000.00,
  installment_amount = 100.00,
  balance            = IF(status IN ('Liquidado', 'Cancelado'), 0.00, 1000.00),
  reason             = 'Préstamo de prueba';

UPDATE loan_payments SET amount = 100.00, notes = NULL;

UPDATE payroll_lines pl SET
  pl.base_salary      = 10000.00,
  pl.gross_pay        = 5000.00,
  pl.other_deductions = 0.00,
  pl.loan_deduction   = COALESCE(
    (SELECT SUM(lp.amount) FROM loan_payments lp
      WHERE lp.payroll_line_id = pl.id AND lp.deleted_at IS NULL), 0.00),
  pl.reference_number = IF(pl.reference_number IS NULL, NULL, 'REF-PRUEBA'),
  pl.notes            = NULL;

UPDATE payroll_lines SET net_pay = gross_pay - loan_deduction - other_deductions;

UPDATE payroll_periods pp
  LEFT JOIN (
    SELECT payroll_period_id,
           SUM(gross_pay)                          AS gross,
           SUM(loan_deduction + other_deductions)  AS deductions,
           SUM(net_pay)                            AS net
      FROM payroll_lines
     WHERE deleted_at IS NULL
     GROUP BY payroll_period_id
  ) t ON t.payroll_period_id = pp.id
SET pp.total_gross      = COALESCE(t.gross, 0.00),
    pp.total_deductions = COALESCE(t.deductions, 0.00),
    pp.total_net        = COALESCE(t.net, 0.00);

-- Proveedores: la razón social se queda; RFC, domicilio y contacto no -----------------
UPDATE suppliers SET
  tax_id       = IF(tax_id IS NULL, NULL, CONCAT('XAXX', LPAD(id, 9, '0'))),
  address      = IF(address IS NULL, NULL, 'Domicilio de prueba'),
  postal_code  = IF(postal_code IS NULL, NULL, '00000'),
  contact_name = IF(contact_name IS NULL, NULL, CONCAT('Contacto ', id)),
  email        = CONCAT('proveedor', id, '@staging.test'),
  phone        = IF(phone IS NULL, NULL, '5550000000'),
  mobile       = IF(mobile IS NULL, NULL, '5550000000'),
  notes        = NULL;

-- Usuarios: el superadmin conserva nombre y correo; todos usan la contraseña de staging ----
UPDATE users SET
  name  = IF(role = 'superadmin', name,  CONCAT('Usuario ', id)),
  email = IF(role = 'superadmin', email, CONCAT('usuario', id, '@staging.test')),
  password             = @staging_password_hash,
  must_change_password = 0;

-- Ventas, entregas y pagos: notas libres, placas, ubicaciones y referencias bancarias ------
UPDATE sales SET notes = NULL;
UPDATE sale_details SET notes = NULL;
UPDATE sale_payments SET
  reference_number = IF(reference_number IS NULL, NULL, 'REF-PRUEBA'),
  notes            = NULL;
UPDATE purchase_payments SET
  reference_number = IF(reference_number IS NULL, NULL, 'REF-PRUEBA'),
  notes            = NULL;
UPDATE sale_deliveries SET
  transport_plate = IF(transport_plate IS NULL, NULL, 'PRUEBA-00'),
  notes           = NULL;
UPDATE sale_delivery_logs SET location = NULL, notes = NULL;
UPDATE transfers SET
  transport_plate = IF(transport_plate IS NULL, NULL, 'PRUEBA-00'),
  notes           = NULL;
UPDATE transfer_details SET notes = NULL;
UPDATE purchases SET notes = NULL;
UPDATE stock_movements SET notes = NULL;

-- Gastos: las notas son texto libre y pueden traer nombres -------------------------
UPDATE expenses SET notes = NULL;

-- Contabilidad: las descripciones pueden nombrar clientes, proveedores o empleados ----
-- Las cuentas y los montos se quedan, para que los reportes cuadren igual.
UPDATE accounting_vouchers SET description = CONCAT('Póliza ', type, ' ', folio);
UPDATE accounting_voucher_lines SET description = NULL;

-- Avisos: pueden mencionar clientes o empleados -------------------------------------
UPDATE notifications SET
  title = 'Aviso de prueba',
  body  = 'Contenido de prueba';

COMMIT;

SELECT 'anonimizar.sql terminado' AS resultado;
