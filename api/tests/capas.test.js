const request = require('supertest');
const app = require('../src/app');
const db = require('../src/db');
const { PASSWORD } = require('../scripts/seed');

async function loginAs(email) {
  const res = await request(app).post('/api/auth/login').send({ email, password: PASSWORD });
  return res.body.token;
}

describe('Assignment A - CAPA API', () => {
  const createdCapaIds = [];

  afterAll(async () => {
    if (createdCapaIds.length > 0) {
      await db.transaction(async (client) => {
        await client.query(
          "DELETE FROM audit_logs WHERE entity_type = 'capa' AND entity_id = ANY($1::int[])",
          [createdCapaIds]
        );
        await client.query('DELETE FROM capas WHERE id = ANY($1::int[])', [createdCapaIds]);
      });
    }
    await db.pool.end();
  });

  test('lists seeded CAPAs and refuses closing CAPA-002 because action is missing (400)', async () => {
    const qmToken = await loginAs('qm@eqms.local');
    const listRes = await request(app)
      .get('/api/capas')
      .set('Authorization', `Bearer ${qmToken}`);
    expect(listRes.status).toBe(200);

    const capa002 = listRes.body.find((c) => c.number === 'CAPA-002');
    expect(capa002).toBeDefined();
    expect(capa002.status).toBe('Root cause found');
    expect(capa002.action).toBeNull();

    const closeAttempt = await request(app)
      .post(`/api/capas/${capa002.id}/close`)
      .set('Authorization', `Bearer ${qmToken}`)
      .send({ password: PASSWORD });
    expect(closeAttempt.status).toBe(400);
  });

  test('returns 404 for nonexistent CAPA', async () => {
    const token = await loginAs('author@eqms.local');
    const res = await request(app)
      .get('/api/capas/999999')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(404);
  });

  test('blocks Track B roles with 403 and blocks author from closing CAPAs (403)', async () => {
    const viewerToken = await loginAs('viewer@eqms.local');
    const authorToken = await loginAs('author@eqms.local');
    const qmToken = await loginAs('qm@eqms.local');

    const viewerGet = await request(app)
      .get('/api/capas')
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(viewerGet.status).toBe(403);

    const listRes = await request(app)
      .get('/api/capas')
      .set('Authorization', `Bearer ${qmToken}`);
    const capa001 = listRes.body.find((c) => c.number === 'CAPA-001');

    const authorPatch = await request(app)
      .patch(`/api/capas/${capa001.id}`)
      .set('Authorization', `Bearer ${authorToken}`)
      .send({ root_cause: 'Author should not mutate CAPA' });
    expect(authorPatch.status).toBe(403);

    const authorClose = await request(app)
      .post(`/api/capas/${capa001.id}/close`)
      .set('Authorization', `Bearer ${authorToken}`)
      .send({ password: PASSWORD });
    expect(authorClose.status).toBe(403);
  });

  test('full CAPA lifecycle: create Open -> root_cause -> action -> bad e-sig 401 -> close -> immutable 409', async () => {
    const authorToken = await loginAs('author@eqms.local');
    const qmToken = await loginAs('qm@eqms.local');
    const capaNum = `CAPA-T${Date.now()}`;

    const createRes = await request(app)
      .post('/api/capas')
      .set('Authorization', `Bearer ${authorToken}`)
      .send({
        number: capaNum,
        source: 'Internal audit',
        title: 'Test CAPA lifecycle',
        description: 'Observed issue during test run',
        due_date: '2026-12-31',
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.status).toBe('Open');
    createdCapaIds.push(createRes.body.id);

    const capaId = createRes.body.id;

    // Cannot close directly from Open (409)
    const closeOpen = await request(app)
      .post(`/api/capas/${capaId}/close`)
      .set('Authorization', `Bearer ${qmToken}`)
      .send({ password: PASSWORD });
    expect(closeOpen.status).toBe(409);

    // Record root cause -> status transitions to Root cause found
    const rcRes = await request(app)
      .patch(`/api/capas/${capaId}`)
      .set('Authorization', `Bearer ${qmToken}`)
      .send({ root_cause: 'Missing automated check' });
    expect(rcRes.status).toBe(200);
    expect(rcRes.body.status).toBe('Root cause found');

    // Record action
    const actRes = await request(app)
      .patch(`/api/capas/${capaId}`)
      .set('Authorization', `Bearer ${qmToken}`)
      .send({ action: 'Added automated check and trained team' });
    expect(actRes.status).toBe(200);

    // Wrong password rejected (401)
    const badClose = await request(app)
      .post(`/api/capas/${capaId}/close`)
      .set('Authorization', `Bearer ${qmToken}`)
      .send({ password: 'bad' });
    expect(badClose.status).toBe(401);

    // Close with valid e-signature
    const closeOk = await request(app)
      .post(`/api/capas/${capaId}/close`)
      .set('Authorization', `Bearer ${qmToken}`)
      .send({ password: PASSWORD });
    expect(closeOk.status).toBe(200);
    expect(closeOk.body.status).toBe('Closed');
    expect(closeOk.body.audit_logs.some((l) => l.action === 'CLOSED' && l.e_signed === true)).toBe(true);

    // Closed CAPA cannot be modified (409)
    const patchClosed = await request(app)
      .patch(`/api/capas/${capaId}`)
      .set('Authorization', `Bearer ${qmToken}`)
      .send({ action: 'Post-close tamper' });
    expect(patchClosed.status).toBe(409);
  });

  test('supports search, sorting, pagination, and rejects invalid query params (400)', async () => {
    const qmToken = await loginAs('qm@eqms.local');

    const searchRes = await request(app)
      .get('/api/capas?search=CAPA-002&sort=due_date&order=asc&limit=5')
      .set('Authorization', `Bearer ${qmToken}`);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body).toHaveLength(1);
    expect(searchRes.body[0].number).toBe('CAPA-002');

    const badOrder = await request(app)
      .get('/api/capas?order=sideways')
      .set('Authorization', `Bearer ${qmToken}`);
    expect(badOrder.status).toBe(400);
  });
});
