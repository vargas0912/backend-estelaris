/**
 * Makes supertest connect through the IPv6 loopback.
 *
 * supertest listens on a random port of the "::" wildcard and then connects to
 * 127.0.0.1. On macOS that port may already be held on IPv4 by another program,
 * which then receives the request: tests fail with "socket hang up" or an
 * unexpected status. Connecting to [::1] avoids those IPv4 listeners. It relies
 * on supertest internals; src/tests/unit/test-setup.test.js fails if they change.
 */
const Test = require('supertest/lib/test');

const { serverAddress } = Test.prototype;

Test.prototype.serverAddress = function(app, path) {
  return serverAddress.call(this, app, path).replace('//127.0.0.1:', '//[::1]:');
};
