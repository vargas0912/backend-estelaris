const { FORBIDDEN } = require('../constants/forbidden');
const logger = require('./logger');

const GENERIC_SERVER_ERROR = 'Ocurrió un error inesperado. Intenta de nuevo más tarde.';

/**
 * Códigos de negocio que los servicios lanzan como `new Error('CODIGO[: detalle]')`.
 * Son errores del caso (no del servidor): se responden con su status y solo el código,
 * sin el detalle que trae el mensaje.
 */
const DOMAIN_ERRORS = {
  NO_OPEN_PERIOD_FOR_DATE: 422,
  PURCHASE_NOT_RECEIVED: 422,
  UNBALANCED_VOUCHER: 422,
  ACCOUNT_NOT_ALLOWS_MOVEMENTS: 422,
  ACCOUNT_NOT_FOUND: 404,
  LOT_NOT_FOUND: 404,
  NOT_FOUND: 404,
  VOUCHER_ALREADY_CANCELLED: 409
};

// Errores de MySQL causados por los datos que manda el cliente
const MYSQL_DATA_ERRORS = [
  'ER_DATA_TOO_LONG',
  'ER_WARN_DATA_OUT_OF_RANGE',
  'ER_TRUNCATED_WRONG_VALUE',
  'ER_TRUNCATED_WRONG_VALUE_FOR_FIELD',
  'ER_BAD_NULL_ERROR',
  'ER_NO_DEFAULT_FOR_FIELD'
];

const handleHttpError = (res, message, code = 403) => {
  res.status(code);
  res.send({ error: message });
};

/**
 * Standard 403 body: { error: <es-MX message>, code: <STABLE_CODE> }
 * @param {string} code Key of the FORBIDDEN catalog
 */
const handleForbidden = (res, code) => {
  let message = FORBIDDEN[code];
  if (!message) {
    // Unregistered code: fix the call site, but never answer a 403 without `error`.
    logger.error(`handleForbidden: unknown code "${code}"`);
    message = FORBIDDEN.ERROR_NOT_PERMISSION;
  }
  res.status(403);
  res.send({ error: message, code });
};

/**
 * Datos de la petición para el log: método, ruta y usuario. Nunca el cuerpo,
 * que puede traer contraseñas o datos personales.
 */
const requestMeta = (res) => {
  const req = res && res.req;
  if (!req) return {};
  return {
    method: req.method,
    path: req.originalUrl,
    userId: req.user ? req.user.id : undefined
  };
};

const errorText = (error) => (error && error.message ? error.message : String(error));

/**
 * Standard 500 body: { error: <generic es-MX message>, code: <context> }.
 * The technical detail goes to the logs, never to the client.
 * @param {string} context Stable identifier of the failed operation
 * @param {Error} error Original error
 */
const handleServerError = (res, context, error) => {
  logger.error(`${context} -> ${errorText(error)}`, {
    ...requestMeta(res),
    errorName: error && error.name,
    stack: error && error.stack
  });
  res.status(500);
  res.send({ error: GENERIC_SERVER_ERROR, code: context });
};

/**
 * Clasifica un error que no es del servidor: regresa { status, error } o null.
 * @param {Error} error
 */
const classifyClientError = (error) => {
  if (!error) return null;

  // Error de servicio con status explícito (p. ej. error.status = 422)
  const explicit = Number(error.status || error.statusCode);
  if (explicit >= 400 && explicit < 500) {
    return { status: explicit, error: error.message || 'BAD_REQUEST' };
  }

  // Código de negocio lanzado como Error('CODIGO') o Error('CODIGO: detalle')
  if (typeof error.message === 'string') {
    const code = error.message.split(/[:\s]/)[0];
    if (DOMAIN_ERRORS[code]) return { status: DOMAIN_ERRORS[code], error: code };
  }

  switch (error.name) {
    case 'SequelizeUniqueConstraintError':
      return { status: 400, error: 'DUPLICATE_RECORD' };
    case 'SequelizeValidationError':
      return { status: 400, error: 'INVALID_DATA' };
    case 'SequelizeForeignKeyConstraintError': {
      // 1451: otros registros dependen de este; 1452: apunta a uno que no existe
      const errno = error.original && error.original.errno;
      return errno === 1451
        ? { status: 409, error: 'RECORD_IN_USE' }
        : { status: 400, error: 'INVALID_REFERENCE' };
    }
    case 'SequelizeDatabaseError': {
      const mysqlCode = error.original && error.original.code;
      return MYSQL_DATA_ERRORS.includes(mysqlCode) ? { status: 400, error: 'INVALID_DATA' } : null;
    }
    default:
      return null;
  }
};

/**
 * Respuesta para el `catch` de un controlador o middleware.
 * - Errores del caso (status 4xx del servicio, códigos de negocio, datos inválidos
 *   o duplicados): 4xx con un código estable, y un aviso (warn) en el log.
 * - Todo lo demás es falla del servidor: 500 con mensaje genérico; el detalle
 *   y el stack van solo al log (error).
 * En ningún caso llega al cliente el texto técnico de Sequelize o MySQL.
 * @param {object} res Express response
 * @param {string} context Stable identifier of the failed operation (ej. ERROR_ADDING_RECORD)
 * @param {Error} error Original error
 */
const handleCatchError = (res, context, error) => {
  const clientError = classifyClientError(error);

  if (!clientError) {
    handleServerError(res, context, error);
    return;
  }

  logger.warn(`${context} -> ${errorText(error)}`, {
    ...requestMeta(res),
    status: clientError.status,
    errorName: error && error.name
  });
  res.status(clientError.status);
  res.send({ error: clientError.error, code: context });
};

module.exports = {
  handleHttpError,
  handleForbidden,
  handleServerError,
  handleCatchError,
  classifyClientError,
  GENERIC_SERVER_ERROR
};
