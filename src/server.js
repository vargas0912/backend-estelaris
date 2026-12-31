const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const compression = require('compression');
const rateLimit = require('express-rate-limit');

const swaggerUI = require('swagger-ui-express');
const openApiConfiguration = require('../docs/swagger');

const { sequelize } = require('./models/index');
const logger = require('./utils/logger');
const { corsOrigins, productionWarnings } = require('./config/security');
const { csrfProtection } = require('./middlewares/csrf');
const { checkDatabase } = require('./utils/healthCheck');
const { resolveUnhandledError } = require('./utils/unhandledError');

class Server {
  constructor(environment) {
    this.app = express();
    this.port = process.env.PORT || 3000;

    this.dbConnect();
    this.middlewares();
    this.routes();
    this.errorHandler();
  }

  start() {
    this.server = this.express.listen(3000);
  }

  stop() {
    if (this.httpServer) this.httpServer.close();
  }

  async dbConnect() {
    try {
      await sequelize.authenticate();
      logger.info(`MySQL is online. Environment: ${process.env.NODE_ENV}`);
    } catch (e) {
      logger.error('MySQL connection error:', { error: e.message, stack: e.stack });
      process.exit(1);
    }
  }

  middlewares() {
    // Proxy inverso (nginx, balanceador): cantidad de saltos de confianza para que
    // req.ip sea la IP real del cliente (rate limiting, logs). Solo debe activarse
    // cuando la app está detrás de un proxy; sin proxy, el cliente podría falsificar
    // X-Forwarded-For. Acepta un número de saltos (ej. 1) o un valor de Express
    // como 'loopback'.
    if (process.env.TRUST_PROXY) {
      const trustProxy = process.env.TRUST_PROXY;
      this.app.set('trust proxy', /^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy);
    }

    // Seguridad - Helmet para headers HTTP seguros
    this.app.use(helmet({
      contentSecurityPolicy: false, // Desactivar CSP para permitir Swagger UI
      crossOriginEmbedderPolicy: false
    }));

    // CORS: solo los orígenes de FRONTEND_URL (separados por coma). Si el front y la
    // API se sirven bajo el mismo dominio (Nginx), CORS no interviene. Sin
    // FRONTEND_URL no se permite ningún origen externo.
    const allowedOrigins = corsOrigins();
    this.app.use(cors({
      origin: allowedOrigins.length ? allowedOrigins : false,
      credentials: true
    }));

    // Cookie parser
    this.app.use(cookieParser());

    // Compresión gzip para mejorar performance
    this.app.use(compression());

    // Rate limiting - DESHABILITADO EN TESTS
    if (!process.env.DISABLE_RATE_LIMIT) {
      // Rate limiting global por IP - por defecto 100 requests por 15 minutos.
      // Configurable con RATE_LIMIT_GLOBAL_MAX: varios usuarios detrás de la misma
      // IP pública (ej. una sucursal) comparten este límite.
      const globalLimiter = rateLimit({
        windowMs: 15 * 60 * 1000, // 15 minutos
        max: Number(process.env.RATE_LIMIT_GLOBAL_MAX) || 100, // Límite de requests por ventana
        message: {
          error: 'Too many requests from this IP, please try again later.'
        },
        standardHeaders: true, // Retornar info de rate limit en headers `RateLimit-*`
        legacyHeaders: false // Deshabilitar headers `X-RateLimit-*`
      });
      this.app.use(globalLimiter);

      // Rate limiting específico para rutas de autenticación - 5 requests por 15 minutos
      const authLimiter = rateLimit({
        windowMs: 15 * 60 * 1000, // 15 minutos
        max: 5, // Límite de 5 intentos de login
        message: {
          error: 'Too many authentication attempts, please try again later.'
        },
        standardHeaders: true,
        legacyHeaders: false,
        // Solo aplicar a POST requests (login/register)
        skipSuccessfulRequests: true // No contar requests exitosos
      });
      this.app.use('/api/auth', authLimiter);
    }

    // Body parser - Limitar tamaño del payload a 10kb por seguridad
    this.app.use(express.json({ limit: '10kb' }));
    this.app.use(express.urlencoded({ extended: true, limit: '10kb' }));

    // Archivos estáticos
    this.app.use(express.static('storage'));

    // Documentación Swagger
    this.app.use('/documentation', swaggerUI.serve, swaggerUI.setup(openApiConfiguration));
  }

  routes() {
    this.app.get('/openapi.json', (req, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.send(openApiConfiguration);
    });

    // Health check: responde 200 solo si MySQL contesta; si no, 503 para que el
    // monitoreo (o el script de despliegue) lo note. El detalle va al log.
    this.app.get('/health', async (req, res) => {
      const database = await checkDatabase(sequelize);
      res.status(database.ok ? 200 : 503).json({
        status: database.ok ? 'ok' : 'error',
        database: database.ok ? 'ok' : 'unavailable',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        environment: process.env.NODE_ENV || 'development'
      });
    });

    // API routes (con protección CSRF en métodos que modifican datos)
    this.app.use('/api', csrfProtection, require('./routes'));
  }

  errorHandler() {
    // Manejo de rutas no encontradas (404)
    this.app.use((req, res) => {
      logger.warn(`404 - Route not found: ${req.method} ${req.originalUrl}`);
      res.status(404).json({
        error: 'Route not found',
        path: req.originalUrl,
        method: req.method
      });
    });

    // Middleware global de manejo de errores (lo que llega con next(err) o se lanza
    // fuera de un try/catch). Nunca manda al cliente el mensaje técnico ni el stack.
    // eslint-disable-next-line no-unused-vars
    this.app.use((err, req, res, next) => {
      const { status, body } = resolveUnhandledError(err);
      const meta = {
        error: err && err.message,
        path: req.originalUrl,
        method: req.method,
        userId: req.user ? req.user.id : undefined
      };

      if (status >= 500) {
        logger.error('Unhandled error:', { ...meta, stack: err && err.stack });
      } else {
        logger.warn('Request rejected:', { ...meta, status });
      }

      res.status(status).json(body);
    });
  }

  listen() {
    if (process.env.NODE_ENV === 'production') {
      productionWarnings().forEach((warning) => logger.warn(`[seguridad] ${warning}`));
    }

    this.httpServer = this.app.listen(this.port, () => {
      logger.info(`Server running on port ${this.port}`);
      logger.info(`Environment: ${process.env.NODE_ENV || 'development'}`);
      logger.info(`Swagger documentation available at: http://localhost:${this.port}/documentation`);
    });

    // Railway's load balancer closes idle keep-alive connections after ~75s.
    // Node.js must close its end first to avoid mid-request ERR_NETWORK_CHANGED.
    this.httpServer.keepAliveTimeout = 120000; // 120s > Railway LB timeout
    this.httpServer.headersTimeout = 125000; // must be > keepAliveTimeout
  }
}

module.exports = Server;
