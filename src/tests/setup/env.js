/**
 * Pins the security settings the integration tests are written for, so a local
 * .env cannot change the result. dotenv never overrides variables already set.
 * Tests that need other modes set and restore them themselves.
 */
process.env.AUTH_ALLOW_BEARER = 'true';
process.env.CSRF_MODE = 'report';
