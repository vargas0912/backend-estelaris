const { handleCatchError, classifyClientError, GENERIC_SERVER_ERROR } = require('../../utils/handleErorr');
const logger = require('../../utils/logger');

const mockRes = (req) => ({ req, status: jest.fn().mockReturnThis(), send: jest.fn() });

// Errores con la forma que arma Sequelize: el nombre y `original` (el error de mysql2)
const sequelizeError = (name, message, original) => Object.assign(new Error(message), { name, original });

describe('handleCatchError: fallas del servidor', () => {
  let errorSpy;
  let warnSpy;

  beforeEach(() => {
    errorSpy = jest.spyOn(logger, 'error').mockImplementation(() => {});
    warnSpy = jest.spyOn(logger, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    errorSpy.mockRestore();
    warnSpy.mockRestore();
  });

  test('un error inesperado responde 500 genérico y no manda el texto técnico', () => {
    const res = mockRes({ method: 'POST', originalUrl: '/api/sales', user: { id: 7 } });
    handleCatchError(res, 'ERROR_ADDING_RECORD', new Error('connect ECONNREFUSED 10.0.0.5:3306'));

    expect(res.status).toHaveBeenCalledWith(500);
    const body = res.send.mock.calls[0][0];
    expect(body).toEqual({ error: GENERIC_SERVER_ERROR, code: 'ERROR_ADDING_RECORD' });
    expect(JSON.stringify(body)).not.toMatch(/ECONNREFUSED|10\.0\.0\.5/);
  });

  test('registra el error con detalle, stack, método, ruta y usuario', () => {
    const res = mockRes({ method: 'POST', originalUrl: '/api/sales', user: { id: 7 } });
    const error = new TypeError("Cannot read properties of null (reading 'id')");
    handleCatchError(res, 'ERROR_ADDING_RECORD', error);

    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("Cannot read properties of null (reading 'id')"),
      expect.objectContaining({
        method: 'POST',
        path: '/api/sales',
        userId: 7,
        errorName: 'TypeError',
        stack: error.stack
      })
    );
    expect(warnSpy).not.toHaveBeenCalled();
  });

  test('un SequelizeDatabaseError que no es de datos es falla del servidor', () => {
    const res = mockRes();
    const error = sequelizeError('SequelizeDatabaseError', "Unknown column 'x' in 'field list'", { code: 'ER_BAD_FIELD_ERROR' });
    handleCatchError(res, 'ERROR_GET_RECORD', error);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(JSON.stringify(res.send.mock.calls[0][0])).not.toMatch(/Unknown column/);
    expect(errorSpy).toHaveBeenCalled();
  });

  test('funciona sin req en la respuesta y con un valor que no es Error', () => {
    const res = { status: jest.fn().mockReturnThis(), send: jest.fn() };
    handleCatchError(res, 'ERROR_X', 'texto suelto');
    expect(res.status).toHaveBeenCalledWith(500);
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('texto suelto'), expect.any(Object));
  });
});

describe('handleCatchError: errores del caso', () => {
  let errorSpy;
  let warnSpy;

  beforeEach(() => {
    errorSpy = jest.spyOn(logger, 'error').mockImplementation(() => {});
    warnSpy = jest.spyOn(logger, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    errorSpy.mockRestore();
    warnSpy.mockRestore();
  });

  test.each([
    ['SequelizeValidationError', 'Validation error: name cannot be null', undefined, 400, 'INVALID_DATA'],
    ['SequelizeUniqueConstraintError', 'Validation error', { code: 'ER_DUP_ENTRY' }, 400, 'DUPLICATE_RECORD'],
    ['SequelizeForeignKeyConstraintError', 'Cannot add or update a child row', { errno: 1452 }, 400, 'INVALID_REFERENCE'],
    ['SequelizeForeignKeyConstraintError', 'Cannot delete or update a parent row', { errno: 1451 }, 409, 'RECORD_IN_USE'],
    ['SequelizeDatabaseError', "Data too long for column 'name' at row 1", { code: 'ER_DATA_TOO_LONG' }, 400, 'INVALID_DATA'],
    ['SequelizeDatabaseError', "Out of range value for column 'qty'", { code: 'ER_WARN_DATA_OUT_OF_RANGE' }, 400, 'INVALID_DATA']
  ])('%s (%s) responde %i %s', (name, message, original, status, code) => {
    const res = mockRes({ method: 'PUT', originalUrl: '/api/products/3' });
    handleCatchError(res, 'ERROR_UPDATE_RECORD', sequelizeError(name, message, original));

    expect(res.status).toHaveBeenCalledWith(status);
    expect(res.send).toHaveBeenCalledWith({ error: code, code: 'ERROR_UPDATE_RECORD' });
    expect(JSON.stringify(res.send.mock.calls[0][0])).not.toContain(message);
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining(message), expect.objectContaining({ status }));
    expect(errorSpy).not.toHaveBeenCalled();
  });

  test.each([
    ['NO_OPEN_PERIOD_FOR_DATE', 422, 'NO_OPEN_PERIOD_FOR_DATE'],
    ['ACCOUNT_NOT_FOUND: 1101-001', 404, 'ACCOUNT_NOT_FOUND'],
    ['UNBALANCED_VOUCHER: cargos 10 ≠ abonos 9', 422, 'UNBALANCED_VOUCHER'],
    ['LOT_NOT_FOUND for product 5', 404, 'LOT_NOT_FOUND'],
    ['VOUCHER_ALREADY_CANCELLED', 409, 'VOUCHER_ALREADY_CANCELLED']
  ])('código de negocio "%s" responde %i con solo el código', (message, status, code) => {
    const res = mockRes();
    handleCatchError(res, 'ERROR_ADDING_RECORD', new Error(message));

    expect(res.status).toHaveBeenCalledWith(status);
    expect(res.send).toHaveBeenCalledWith({ error: code, code: 'ERROR_ADDING_RECORD' });
  });

  test('error de servicio con status 4xx conserva status y código', () => {
    const res = mockRes();
    const error = Object.assign(new Error('CODE_DUPLICATE'), { status: 422 });
    handleCatchError(res, 'ERROR_ADDING_RECORD', error);

    expect(res.status).toHaveBeenCalledWith(422);
    expect(res.send).toHaveBeenCalledWith({ error: 'CODE_DUPLICATE', code: 'ERROR_ADDING_RECORD' });
  });

  test('un status 5xx en el error no se toma como error del caso', () => {
    expect(classifyClientError(Object.assign(new Error('boom'), { status: 503 }))).toBeNull();
    expect(classifyClientError(null)).toBeNull();
  });
});
