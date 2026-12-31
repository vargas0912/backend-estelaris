const { GENERIC_SERVER_ERROR } = require('./handleErorr');

// Errores del body parser de Express (JSON mal formado, cuerpo muy grande, etc.)
const BODY_PARSER_ERRORS = {
  'entity.parse.failed': 'INVALID_JSON',
  'entity.too.large': 'PAYLOAD_TOO_LARGE',
  'request.size.invalid': 'INVALID_REQUEST',
  'encoding.unsupported': 'INVALID_REQUEST',
  'charset.unsupported': 'INVALID_REQUEST'
};

/**
 * Traduce un error que llegó al manejador global de Express a { status, body }.
 * Errores del cliente (body parser, subida de archivos, http-errors 4xx) conservan
 * su status con un código estable; todo lo demás es 500 con mensaje genérico.
 * Nunca incluye el mensaje técnico ni el stack.
 * @param {Error} err
 * @returns {{ status: number, body: object }}
 */
const resolveUnhandledError = (err) => {
  if (err && err.name === 'MulterError') {
    return { status: 400, body: { error: err.code || 'INVALID_UPLOAD' } };
  }

  const status = Number(err && (err.status || err.statusCode)) || 500;

  if (status >= 400 && status < 500) {
    const code = (err && BODY_PARSER_ERRORS[err.type]) || 'BAD_REQUEST';
    return { status, body: { error: code } };
  }

  return {
    status: status >= 500 && status < 600 ? status : 500,
    body: { error: GENERIC_SERVER_ERROR, code: 'INTERNAL_SERVER_ERROR' }
  };
};

module.exports = { resolveUnhandledError };
