const { checkDatabase } = require('../../utils/healthCheck');
const { resolveUnhandledError } = require('../../utils/unhandledError');
const { GENERIC_SERVER_ERROR } = require('../../utils/handleErorr');
const logger = require('../../utils/logger');

describe('checkDatabase', () => {
  let errorSpy;

  beforeEach(() => {
    errorSpy = jest.spyOn(logger, 'error').mockImplementation(() => {});
  });

  afterEach(() => errorSpy.mockRestore());

  test('ok cuando MySQL contesta el SELECT 1', async() => {
    const sequelize = { query: jest.fn().mockResolvedValue([[{ 1: 1 }]]) };
    await expect(checkDatabase(sequelize)).resolves.toEqual({ ok: true });
    expect(sequelize.query).toHaveBeenCalledWith('SELECT 1');
    expect(errorSpy).not.toHaveBeenCalled();
  });

  test('no ok y queda en el log cuando la consulta falla', async() => {
    const sequelize = { query: jest.fn().mockRejectedValue(new Error('connect ECONNREFUSED')) };
    await expect(checkDatabase(sequelize)).resolves.toEqual({ ok: false });
    expect(errorSpy).toHaveBeenCalledWith(expect.any(String), { error: 'connect ECONNREFUSED' });
  });

  test('no ok cuando MySQL no contesta a tiempo', async() => {
    const sequelize = { query: jest.fn(() => new Promise(() => {})) };
    await expect(checkDatabase(sequelize, 20)).resolves.toEqual({ ok: false });
    expect(errorSpy).toHaveBeenCalledWith(expect.any(String), { error: expect.stringContaining('DB_HEALTH_TIMEOUT') });
  });
});

describe('resolveUnhandledError', () => {
  test('JSON mal formado responde 400 INVALID_JSON', () => {
    const err = Object.assign(new SyntaxError('Unexpected token } in JSON at position 9'), { status: 400, type: 'entity.parse.failed' });
    expect(resolveUnhandledError(err)).toEqual({ status: 400, body: { error: 'INVALID_JSON' } });
  });

  test('cuerpo muy grande responde 413 PAYLOAD_TOO_LARGE', () => {
    const err = Object.assign(new Error('request entity too large'), { status: 413, type: 'entity.too.large' });
    expect(resolveUnhandledError(err)).toEqual({ status: 413, body: { error: 'PAYLOAD_TOO_LARGE' } });
  });

  test('error de multer responde 400 con su código', () => {
    const err = Object.assign(new Error('File too large'), { name: 'MulterError', code: 'LIMIT_FILE_SIZE' });
    expect(resolveUnhandledError(err)).toEqual({ status: 400, body: { error: 'LIMIT_FILE_SIZE' } });
  });

  test('cualquier otro error responde 500 genérico sin mensaje ni stack', () => {
    const result = resolveUnhandledError(new Error('ER_ACCESS_DENIED_ERROR secreto'));
    expect(result).toEqual({ status: 500, body: { error: GENERIC_SERVER_ERROR, code: 'INTERNAL_SERVER_ERROR' } });
    expect(JSON.stringify(result)).not.toMatch(/secreto|stack/);
  });
});
