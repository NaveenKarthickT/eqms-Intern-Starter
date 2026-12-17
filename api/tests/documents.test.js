const request = require('supertest');
const app = require('../src/app');
const db = require('../src/db');
const { PASSWORD } = require('../scripts/seed');

async function loginAs(email) {
  const res = await request(app).post('/api/auth/login').send({ email, password: PASSWORD });
  return res.body.token;
}

describe('Assignment A - Document Control API', () => {
  const createdDocIds = [];

  afterAll(async () => {
    if (createdDocIds.length > 0) {
      await db.transaction(async (client) => {
        const { rows: revRows } = await client.query(
          'SELECT id FROM document_revisions WHERE document_id = ANY($1::int[])',
          [createdDocIds]
        );
        const revIds = revRows.map((r) => r.id);
        if (revIds.length > 0) {
          await client.query(
            "DELETE FROM audit_logs WHERE entity_type = 'document_revision' AND entity_id = ANY($1::int[])",
            [revIds]
          );
          await client.query('DELETE FROM document_revisions WHERE id = ANY($1::int[])', [revIds]);
        }
        await client.query('DELETE FROM documents WHERE id = ANY($1::int[])', [createdDocIds]);
      });
    }
    await db.pool.end();
  });

  test('lists seeded documents and verifies SOP-002 has Rev 1 Obsolete and Rev 2 Effective', async () => {
    const token = await loginAs('author@eqms.local');
    const listRes = await request(app)
      .get('/api/documents')
      .set('Authorization', `Bearer ${token}`);
    expect(listRes.status).toBe(200);
    const sop002 = listRes.body.find((d) => d.number === 'SOP-002');
    expect(sop002).toBeDefined();
    expect(sop002.latest_revision).toBe(2);
    expect(sop002.latest_status).toBe('Effective');

    const detailRes = await request(app)
      .get(`/api/documents/${sop002.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.revisions).toHaveLength(2);
    const rev1 = detailRes.body.revisions.find((r) => r.revision === 1);
    const rev2 = detailRes.body.revisions.find((r) => r.revision === 2);
    expect(rev1.status).toBe('Obsolete');
    expect(rev2.status).toBe('Effective');
  });

  test('returns 404 for nonexistent document', async () => {
    const token = await loginAs('author@eqms.local');
    const res = await request(app)
      .get('/api/documents/999999')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(404);
  });

  test('blocks Track B roles (viewer, engineer, reviewer) with 403', async () => {
    for (const email of ['viewer@eqms.local', 'engineer@eqms.local', 'reviewer@eqms.local']) {
      const token = await loginAs(email);
      const getRes = await request(app)
        .get('/api/documents')
        .set('Authorization', `Bearer ${token}`);
      expect(getRes.status).toBe(403);

      const postRes = await request(app)
        .post('/api/documents')
        .set('Authorization', `Bearer ${token}`)
        .send({ number: 'SOP-999', title: 'Blocked', type: 'SOP', summary: 'Should fail' });
      expect(postRes.status).toBe(403);
    }
  });

  test('author cannot edit another author Draft revision (403)', async () => {
    const author1Token = await loginAs('author@eqms.local');
    const listRes = await request(app)
      .get('/api/documents')
      .set('Authorization', `Bearer ${author1Token}`);
    const frm001 = listRes.body.find((d) => d.number === 'FRM-001');
    expect(frm001).toBeDefined();

    const patchRes = await request(app)
      .patch(`/api/documents/revisions/${frm001.latest_revision_id}`)
      .set('Authorization', `Bearer ${author1Token}`)
      .send({ summary: 'Unauthorized cross-author edit' });
    expect(patchRes.status).toBe(403);
  });

  test('author cannot approve their own In review document SOP-004 (403)', async () => {
    const authorToken = await loginAs('author@eqms.local');
    const adminToken = await loginAs('admin@eqms.local');
    const listRes = await request(app)
      .get('/api/documents')
      .set('Authorization', `Bearer ${authorToken}`);
    const sop004 = listRes.body.find((d) => d.number === 'SOP-004');
    expect(sop004).toBeDefined();
    expect(sop004.latest_status).toBe('In review');

    // Author role is blocked by requireRole
    const authorApprove = await request(app)
      .post(`/api/documents/revisions/${sop004.latest_revision_id}/approve`)
      .set('Authorization', `Bearer ${authorToken}`)
      .send({ password: PASSWORD });
    expect(authorApprove.status).toBe(403);

    // Even if an author or admin owns a revision, owner cannot self-approve
    const created = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        number: `SOP-SELF-${Date.now()}`,
        title: 'Self Approval Check',
        type: 'SOP',
        summary: 'Admin owns this revision',
      });
    expect(created.status).toBe(201);
    createdDocIds.push(created.body.id);

    const revId = created.body.revisions[0].id;
    await request(app)
      .post(`/api/documents/revisions/${revId}/submit`)
      .set('Authorization', `Bearer ${adminToken}`);

    const selfApprove = await request(app)
      .post(`/api/documents/revisions/${revId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ password: PASSWORD });
    expect(selfApprove.status).toBe(403);
  });

  test('full document lifecycle: draft -> submit -> e-sig validation -> approve -> rev 2 supersedes rev 1', async () => {
    const authorToken = await loginAs('author@eqms.local');
    const approverToken = await loginAs('approver@eqms.local');
    const docNum = `SOP-T${Date.now()}`;

    const createRes = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${authorToken}`)
      .send({
        number: docNum,
        title: 'Lifecycle Test SOP',
        type: 'SOP',
        reason_for_change: 'Initial release',
        summary: 'Draft summary',
      });
    expect(createRes.status).toBe(201);
    createdDocIds.push(createRes.body.id);

    const docId = createRes.body.id;
    const rev1Id = createRes.body.revisions[0].id;

    // Cannot approve a Draft directly (409)
    const directApprove = await request(app)
      .post(`/api/documents/revisions/${rev1Id}/approve`)
      .set('Authorization', `Bearer ${approverToken}`)
      .send({ password: PASSWORD });
    expect(directApprove.status).toBe(409);

    // Edit Draft
    const editRes = await request(app)
      .patch(`/api/documents/revisions/${rev1Id}`)
      .set('Authorization', `Bearer ${authorToken}`)
      .send({ summary: 'Updated draft summary' });
    expect(editRes.status).toBe(200);

    // Submit Draft -> In review
    const submitRes = await request(app)
      .post(`/api/documents/revisions/${rev1Id}/submit`)
      .set('Authorization', `Bearer ${authorToken}`);
    expect(submitRes.status).toBe(200);
    expect(submitRes.body.revisions[0].status).toBe('In review');

    // Editing an In review revision fails (409)
    const editInReview = await request(app)
      .patch(`/api/documents/revisions/${rev1Id}`)
      .set('Authorization', `Bearer ${authorToken}`)
      .send({ summary: 'Should fail' });
    expect(editInReview.status).toBe(409);

    // Missing or wrong e-signature password fails (400 / 401)
    const missingPwd = await request(app)
      .post(`/api/documents/revisions/${rev1Id}/approve`)
      .set('Authorization', `Bearer ${approverToken}`)
      .send({});
    expect(missingPwd.status).toBe(400);

    const wrongPwd = await request(app)
      .post(`/api/documents/revisions/${rev1Id}/approve`)
      .set('Authorization', `Bearer ${approverToken}`)
      .send({ password: 'WrongPassword!' });
    expect(wrongPwd.status).toBe(401);

    // Valid e-signature approves Rev 1 -> Effective
    const approve1 = await request(app)
      .post(`/api/documents/revisions/${rev1Id}/approve`)
      .set('Authorization', `Bearer ${approverToken}`)
      .send({ password: PASSWORD });
    expect(approve1.status).toBe(200);
    expect(approve1.body.revisions[0].status).toBe('Effective');
    expect(approve1.body.audit_logs.some((l) => l.action === 'APPROVED' && l.e_signed === true)).toBe(true);

    // Create Rev 2, submit, approve -> Rev 1 becomes Obsolete atomically
    const rev2Create = await request(app)
      .post(`/api/documents/${docId}/revisions`)
      .set('Authorization', `Bearer ${authorToken}`)
      .send({ reason_for_change: 'Annual update', summary: 'Updated steps' });
    expect(rev2Create.status).toBe(201);
    const rev2Id = rev2Create.body.created_revision_id;

    // Cannot create Rev 3 while Rev 2 is Draft (409)
    const rev3Conflict = await request(app)
      .post(`/api/documents/${docId}/revisions`)
      .set('Authorization', `Bearer ${authorToken}`)
      .send({ reason_for_change: 'Duplicate', summary: 'Conflict' });
    expect(rev3Conflict.status).toBe(409);

    await request(app)
      .post(`/api/documents/revisions/${rev2Id}/submit`)
      .set('Authorization', `Bearer ${authorToken}`);

    const approve2 = await request(app)
      .post(`/api/documents/revisions/${rev2Id}/approve`)
      .set('Authorization', `Bearer ${approverToken}`)
      .send({ password: PASSWORD });
    expect(approve2.status).toBe(200);
    const r1After = approve2.body.revisions.find((r) => r.revision === 1);
    const r2After = approve2.body.revisions.find((r) => r.revision === 2);
    expect(r1After.status).toBe('Obsolete');
    expect(r2After.status).toBe('Effective');
  });

  test('supports search, allow-listed sort/pagination, rejects bad query params (400), and scopes audit logs to Track A', async () => {
    const authorToken = await loginAs('author@eqms.local');

    const searchRes = await request(app)
      .get('/api/documents?search=SOP-002&sort=number&order=desc&limit=1&offset=0')
      .set('Authorization', `Bearer ${authorToken}`);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body).toHaveLength(1);
    expect(searchRes.body[0].number).toBe('SOP-002');

    const badSort = await request(app)
      .get('/api/documents?sort=password_hash')
      .set('Authorization', `Bearer ${authorToken}`);
    expect(badSort.status).toBe(400);

    const badLimit = await request(app)
      .get('/api/documents?limit=500')
      .set('Authorization', `Bearer ${authorToken}`);
    expect(badLimit.status).toBe(400);

    const auditRes = await request(app)
      .get('/api/audit-logs?limit=20')
      .set('Authorization', `Bearer ${authorToken}`);
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.length).toBeGreaterThan(0);
    expect(auditRes.body.every((l) => ['document_revision', 'capa'].includes(l.entity_type))).toBe(true);
  });
});
