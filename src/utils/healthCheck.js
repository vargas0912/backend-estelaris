const logger = require('./logger');

// Tiempo máximo para que MySQL conteste el SELECT 1 del chequeo de salud
const DEFAULT_TIMEOUT_MS = Number(process.env.HEALTH_DB_TIMEOUT_MS) || 3000;

/**
 * Revisa que MySQL conteste con un SELECT 1, con tiempo límite para que el
 * chequeo de salud no se quede colgado si la base o el pool no responden.
 * El motivo de la falla va al log; quien llama solo recibe ok: true/false.
 * @param {Sequelize} sequelize Instancia conectada
 * @param {number} timeoutMs Tiempo límite en milisegundos
 * @returns {Promise<{ ok: boolean }>}
 */
const checkDatabase = async(sequelize, timeoutMs = DEFAULT_TIMEOUT_MS) => {
  let timer;
  const timeout = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`DB_HEALTH_TIMEOUT after ${timeoutMs}ms`)), timeoutMs);
  });

  try {
    await Promise.race([sequelize.query('SELECT 1'), timeout]);
    return { ok: true };
  } catch (error) {
    logger.error('Health check: MySQL no responde', { error: error && error.message });
    return { ok: false };
  } finally {
    clearTimeout(timer);
  }
};

module.exports = { checkDatabase };
