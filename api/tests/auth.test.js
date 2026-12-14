// Example tests. They run against the real database in DATABASE_URL,
// so run `npm run setup` (or start Docker) first.
// Copy this style for your own tests: one behaviour per test, clear names.
const request = require('supertest');
const app = require('../src/app');
const db = require('../src/db');
const { PASSWORD } = require('../scripts/seed');

async function loginAs(email) {
  const res = await request(app).post('/api/auth/login').send({ email, password: PASSWORD });
  return res.body.token;
}

afterAll(() => db.pool.end());

describe('login', () => {
  test('works with the right password', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'author@eqms.local', password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.token).toBeDefined();
    expect(res.body.user.role).toBe('author');
    expect(res.body.user.password_hash).toBeUndefined();
  });

  test('is refused with a wrong password', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'author@eqms.local', password: 'nope' });
    expect(res.status).toBe(401);
  });
});

describe('access control', () => {
  test('a request with no token gets 401', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
  });

  test('an author cannot use an approver-only route (403)', async () => {
    const token = await loginAs('author@eqms.local');
    const res = await request(app)
      .get('/api/example/approver-only')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
  });

  test('an approver can use an approver-only route', async () => {
    const token = await loginAs('approver@eqms.local');
    const res = await request(app)
      .get('/api/example/approver-only')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
  });
});
