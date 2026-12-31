const request = require('supertest');
const server = require('../../app');
const { sequelize, positions } = require('../models/index');
const logger = require('../utils/logger');
const { GENERIC_SERVER_ERROR } = require('../utils/handleErorr');

const api = request(server.app);

/**
 * Errores y chequeo de salud:
 * - /health responde 200 solo si MySQL contesta; 503 si no.
 * - Una falla del servidor en un controlador responde 500 genérico y queda en el log.
 * - Un error del caso (duplicado, datos inválidos) sigue siendo 4xx con código estable.
 * - El manejador global no manda mensaje técnico ni stack.
 */
describe('[ERRORES Y SALUD]', () => {
  let token = '';

  beforeAll(async() => {
    const res = await api
      .post('/api/auth/login')
      .send({ email: 'superadmin@estelaris.com', password: 'Admin123' })
      .expect(200);
    token = res.body.sesion.token;
  });

  afterEach(() => jest.restoreAllMocks());

  test('1. /health con MySQL arriba responde 200 y database ok', async() => {
    const res = await api.get('/health').expect(200);
    expect(res.body).toMatchObject({ status: 'ok', database: 'ok' });
  });

  test('2. /health con MySQL caído responde 503 sin detalle técnico', async() => {
    jest.spyOn(logger, 'error').mockImplementation(() => {});
    jest.spyOn(sequelize, 'query').mockRejectedValueOnce(new Error('connect ECONNREFUSED 127.0.0.1:3306'));

    const res = await api.get('/health').expect(503);
    expect(res.body).toMatchObject({ status: 'error', database: 'unavailable' });
    expect(JSON.stringify(res.body)).not.toMatch(/ECONNREFUSED/);
    expect(logger.error).toHaveBeenCalled();
  });

  test('3. falla del servidor en un controlador responde 500 genérico y la registra', async() => {
    const errorSpy = jest.spyOn(logger, 'error').mockImplementation(() => {});
    jest.spyOn(positions, 'findOne').mockRejectedValueOnce(new Error('ER_LOCK_WAIT_TIMEOUT detalle interno'));

    const res = await api
      .get('/api/positions/1')
      .auth(token, { type: 'bearer' })
      .expect(500);

    expect(res.body).toEqual({ error: GENERIC_SERVER_ERROR, code: 'ERROR_GET_RECORD' });
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('ER_LOCK_WAIT_TIMEOUT detalle interno'),
      expect.objectContaining({ method: 'GET', path: '/api/positions/1', stack: expect.any(String) })
    );
  });

  test('4. registro duplicado sigue siendo 400, con código y sin el texto de Sequelize', async() => {
    const warnSpy = jest.spyOn(logger, 'warn').mockImplementation(() => {});
    const duplicate = Object.assign(new Error('Validation error: positions.name must be unique'), {
      name: 'SequelizeUniqueConstraintError'
    });
    jest.spyOn(positions, 'create').mockRejectedValueOnce(duplicate);

    const res = await api
      .post('/api/positions')
      .auth(token, { type: 'bearer' })
      .send({ name: 'Puesto duplicado' })
      .expect(400);

    expect(res.body).toEqual({ error: 'DUPLICATE_RECORD', code: 'ERROR_ADDING_RECORD' });
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('must be unique'), expect.objectContaining({ status: 400 }));
  });

  test('5. JSON mal formado responde 400 INVALID_JSON sin stack', async() => {
    jest.spyOn(logger, 'warn').mockImplementation(() => {});

    const res = await api
      .post('/api/positions')
      .auth(token, { type: 'bearer' })
      .set('Content-Type', 'application/json')
      .send('{"name": ')
      .expect(400);

    expect(res.body).toEqual({ error: 'INVALID_JSON' });
  });
});
