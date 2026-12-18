const request = require('supertest');
const fs = require('fs');
const path = require('path');
const app = require('../src/app');
const db = require('../src/db');
const { PASSWORD } = require('../scripts/seed');
const { scoreRisk } = require('../src/services/riskMatrix');

async function loginAs(email) {
  const res = await request(app).post('/api/auth/login').send({ email, password: PASSWORD });
  return res.body.token;
}

describe('Assignment B - Risk Register API & Scoring Matrix', () => {
  const createdHazardIds = [];
  const createdDeviceIds = [];

  afterAll(async () => {
    if (createdHazardIds.length > 0 || createdDeviceIds.length > 0) {
      await db.transaction(async (client) => {
        if (createdHazardIds.length > 0) {
          const { rows: ctrlRows } = await client.query(
            'SELECT id FROM risk_controls WHERE hazard_id = ANY($1::int[])',
            [createdHazardIds]
          );
          const ctrlIds = ctrlRows.map((c) => c.id);
          if (ctrlIds.length > 0) {
            await client.query(
              "DELETE FROM audit_logs WHERE entity_type = 'risk_control' AND entity_id = ANY($1::int[])",
              [ctrlIds]
            );
            await client.query('DELETE FROM risk_controls WHERE id = ANY($1::int[])', [ctrlIds]);
          }
          await client.query(
            "DELETE FROM audit_logs WHERE entity_type = 'hazard' AND entity_id = ANY($1::int[])",
            [createdHazardIds]
          );
          await client.query('DELETE FROM hazards WHERE id = ANY($1::int[])', [createdHazardIds]);
        }
        if (createdDeviceIds.length > 0) {
          await client.query(
            "DELETE FROM audit_logs WHERE entity_type = 'device' AND entity_id = ANY($1::int[])",
            [createdDeviceIds]
          );
          await client.query('DELETE FROM devices WHERE id = ANY($1::int[])', [createdDeviceIds]);
        }
      });
    }
    await db.pool.end();
  });

  test('scoring function matches all 10 examples in sample-data/assignment-b/risk-matrix.json', async () => {
    const matrixPath = fs.existsSync('/sample-data/assignment-b/risk-matrix.json')
      ? '/sample-data/assignment-b/risk-matrix.json'
      : path.resolve(__dirname, '..', '..', 'sample-data', 'assignment-b', 'risk-matrix.json');
    const matrixJson = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
    const viewerToken = await loginAs('viewer@eqms.local');

    for (const ex of matrixJson.scoring_examples) {
      if (String(ex.expected).startsWith('error:')) {
        expect(() => scoreRisk(ex.severity, ex.probability)).toThrow(ex.expected.replace('error: ', ''));
        const apiRes = await request(app)
          .post('/api/risks/score')
          .set('Authorization', `Bearer ${viewerToken}`)
          .send({ severity: ex.severity, probability: ex.probability });
        expect(apiRes.status).toBe(400);
      } else {
        expect(scoreRisk(ex.severity, ex.probability).level).toBe(ex.expected);
        const apiRes = await request(app)
          .post('/api/risks/score')
          .set('Authorization', `Bearer ${viewerToken}`)
          .send({ severity: ex.severity, probability: ex.probability });
        expect(apiRes.status).toBe(200);
        expect(apiRes.body.level).toBe(ex.expected);
      }
    }
  });

  test('enforces closure rules on seeded RSK-02 (Fail), RSK-03 (unverified), and RSK-04 (Not acceptable)', async () => {
    const reviewerToken = await loginAs('reviewer@eqms.local');
    const listRes = await request(app)
      .get('/api/risks/hazards')
      .set('Authorization', `Bearer ${reviewerToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.length).toBeGreaterThanOrEqual(10);

    for (const code of ['RSK-02', 'RSK-03', 'RSK-04']) {
      const haz = listRes.body.find((h) => h.code === code);
      expect(haz).toBeDefined();
      const closeRes = await request(app)
        .post(`/api/risks/hazards/${haz.id}/close`)
        .set('Authorization', `Bearer ${reviewerToken}`)
        .send({ password: PASSWORD });
      expect(closeRes.status).toBe(409);
    }
  });

  test('viewer is strictly read-only (403 on mutations) and Track A roles are denied Track B (403)', async () => {
    const viewerToken = await loginAs('viewer@eqms.local');
    const authorToken = await loginAs('author@eqms.local');
    const qmToken = await loginAs('qm@eqms.local');

    // Viewer can read device, matrix, and hazards
    const devRes = await request(app)
      .get('/api/risks/device')
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(devRes.status).toBe(200);
    expect(devRes.body.code).toBe('DEV-01');

    // Viewer gets 403 on write endpoints
    const viewerPost = await request(app)
      .post('/api/risks/hazards')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({
        code: 'RSK-VIEW',
        category: 'Electrical',
        hazard: 'Test',
        sequence_of_events: 'Seq',
        hazardous_situation: 'Sit',
        harm: 'Harm',
        initial_severity: 3,
        initial_probability: 3,
      });
    expect(viewerPost.status).toBe(403);

    // Track A roles get 403 on Track B
    for (const token of [authorToken, qmToken]) {
      const getHaz = await request(app)
        .get('/api/risks/hazards')
        .set('Authorization', `Bearer ${token}`);
      expect(getHaz.status).toBe(403);
    }
  });

  test('returns 404 for missing hazard', async () => {
    const token = await loginAs('engineer@eqms.local');
    const res = await request(app)
      .get('/api/risks/hazards/999999')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(404);
  });

  test('full hazard lifecycle: create -> add control -> verify Pass -> score residual Acceptable -> close with e-sig', async () => {
    const engineerToken = await loginAs('engineer@eqms.local');
    const reviewerToken = await loginAs('reviewer@eqms.local');
    const code = `RSK-T${Date.now()}`;

    const createRes = await request(app)
      .post('/api/risks/hazards')
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({
        code,
        category: 'Software',
        hazard: 'Test hazard',
        sequence_of_events: 'Step 1',
        hazardous_situation: 'Step 2',
        harm: 'Delayed alarm',
        initial_severity: 4,
        initial_probability: 3,
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.initial_risk.level).toBe('Not acceptable');
    createdHazardIds.push(createRes.body.id);
    const hazId = createRes.body.id;

    // Engineer cannot close (403)
    const engClose = await request(app)
      .post(`/api/risks/hazards/${hazId}/close`)
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({ password: PASSWORD });
    expect(engClose.status).toBe(403);

    // Add control
    const addCtrl = await request(app)
      .post(`/api/risks/hazards/${hazId}/controls`)
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({
        description: 'Watchdog timer resets stuck task',
        type: 'design',
        verification_test_id: `TC-${Date.now()}`,
      });
    expect(addCtrl.status).toBe(201);
    const ctrlId = addCtrl.body.controls[0].id;

    // Reviewer verifies control Pass
    const verifyCtrl = await request(app)
      .patch(`/api/risks/controls/${ctrlId}`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({ result: 'Pass' });
    expect(verifyCtrl.status).toBe(200);

    // Engineer updates residual risk to (4, 1) -> Acceptable
    const patchRes = await request(app)
      .patch(`/api/risks/hazards/${hazId}`)
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({ residual_severity: 4, residual_probability: 1 });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.residual_risk.level).toBe('Acceptable');
    expect(patchRes.body.closure_eligibility.can_close).toBe(true);

    // Wrong e-signature fails (401)
    const badClose = await request(app)
      .post(`/api/risks/hazards/${hazId}/close`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({ password: 'wrong' });
    expect(badClose.status).toBe(401);

    // Valid e-signature closes hazard
    const closeOk = await request(app)
      .post(`/api/risks/hazards/${hazId}/close`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({ password: PASSWORD });
    expect(closeOk.status).toBe(200);
    expect(closeOk.body.status).toBe('Closed');
    expect(closeOk.body.audit_logs.some((l) => l.action === 'CLOSED' && l.e_signed === true)).toBe(true);

    // Closed hazard cannot be edited (409)
    const editClosed = await request(app)
      .patch(`/api/risks/hazards/${hazId}`)
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({ harm: 'Tampered' });
    expect(editClosed.status).toBe(409);
  });

  test('filters by risk_level and mitigation_state, rejects bad params (400), and scopes audit logs to Track B', async () => {
    const viewerToken = await loginAs('viewer@eqms.local');

    const failedCtrlHazards = await request(app)
      .get('/api/risks/hazards?mitigation_state=has_fail')
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(failedCtrlHazards.status).toBe(200);
    expect(failedCtrlHazards.body.some((h) => h.code === 'RSK-02')).toBe(true);

    const badFilter = await request(app)
      .get('/api/risks/hazards?risk_level=High')
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(badFilter.status).toBe(400);

    const auditRes = await request(app)
      .get('/api/audit-logs?limit=20')
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.length).toBeGreaterThan(0);
    expect(auditRes.body.every((l) => ['hazard', 'risk_control', 'device'].includes(l.entity_type))).toBe(true);
  });

  test('only admin can add a new device (201), duplicate code returns 409, non-admins get 403', async () => {
    const adminToken = await loginAs('admin@eqms.local');
    const code = `DEV-T${Date.now()}`;

    for (const email of ['engineer@eqms.local', 'reviewer@eqms.local', 'viewer@eqms.local', 'author@eqms.local']) {
      const token = await loginAs(email);
      const denied = await request(app)
        .post('/api/risks/devices')
        .set('Authorization', `Bearer ${token}`)
        .send({
          code,
          name: 'Blocked Device',
          intended_use: 'Test',
          device_class: 'IIa',
        });
      expect(denied.status).toBe(403);
    }

    const createRes = await request(app)
      .post('/api/risks/devices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code,
        name: 'Infusion Pump Model X2',
        intended_use: 'Controlled IV medication delivery in clinical wards.',
        device_class: 'IIb',
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.code).toBe(code);
    createdDeviceIds.push(createRes.body.id);

    const dupRes = await request(app)
      .post('/api/risks/devices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code,
        name: 'Duplicate',
        intended_use: 'Test',
        device_class: 'IIb',
      });
    expect(dupRes.status).toBe(409);

    const listRes = await request(app)
      .get('/api/risks/devices')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.some((d) => d.code === code)).toBe(true);

    const hazByDevice = await request(app)
      .get(`/api/risks/hazards?device_id=${createRes.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(hazByDevice.status).toBe(200);
    expect(hazByDevice.body).toHaveLength(0);
  });
});
