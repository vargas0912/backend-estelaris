const request = require('supertest');
const { allowBearer, csrfMode } = require('../../config/security');

describe('Test setup', () => {
  const app = (req, res) => res.end(req.socket.remoteAddress);

  test.each([
    ['request()', () => request(app)],
    ['request.agent()', () => request.agent(app)]
  ])('%s connects through [::1]', async(name, client) => {
    const pending = client().get('/');
    expect(pending.url).toMatch(/^http:\/\/\[::1\]:\d+\//);

    const res = await pending;

    expect(res.text).toBe('::1');
  });

  test('pins the security modes', () => {
    expect(allowBearer()).toBe(true);
    expect(csrfMode()).toBe('report');
  });
});
