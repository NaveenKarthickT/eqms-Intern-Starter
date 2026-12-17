// Idempotent sample data seeder for Assignment A (Document Control & CAPA)
// and Assignment B (Risk Register). Safe to run repeatedly across container restarts.
const fs = require('fs');
const path = require('path');
const db = require('../src/db');

function resolveSampleDir() {
  if (process.env.SAMPLE_DATA_DIR) return process.env.SAMPLE_DATA_DIR;
  if (fs.existsSync('/sample-data')) return '/sample-data';
  return path.resolve(__dirname, '..', '..', 'sample-data');
}

function loadJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

async function insertAuditLog(client, { entityType, entityId, action, actorId, fromStatus, toStatus, eSigned, comment }) {
  await client.query(
    `INSERT INTO audit_logs (entity_type, entity_id, action, actor_id, from_status, to_status, e_signed, comment)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [entityType, entityId, action, actorId, fromStatus, toStatus, Boolean(eSigned), comment || null]
  );
}

async function seedAssignmentA(client, sampleDir, resolveUserId) {
  const docsPayload = loadJson(path.join(sampleDir, 'assignment-a', 'documents.json'));
  const capasPayload = loadJson(path.join(sampleDir, 'assignment-a', 'capas.json'));

  let docsInserted = 0;
  let revisionsInserted = 0;
  let capasInserted = 0;

  for (const doc of docsPayload.documents) {
    const firstRevOwnerId = resolveUserId(doc.revisions[0]?.owner, `${doc.number} initial owner`);
    const insertedDoc = await client.query(
      `INSERT INTO documents (number, title, type, created_by)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (number) DO NOTHING
       RETURNING id`,
      [doc.number, doc.title, doc.type, firstRevOwnerId]
    );

    let documentId = insertedDoc.rows[0]?.id;
    if (documentId) {
      docsInserted += 1;
    } else {
      const existing = await client.query('SELECT id FROM documents WHERE number = $1', [doc.number]);
      documentId = existing.rows[0].id;
    }

    for (const rev of doc.revisions) {
      const ownerId = resolveUserId(rev.owner, `${doc.number} rev ${rev.revision} owner`);
      const approvedBy = resolveUserId(rev.approved_by, `${doc.number} rev ${rev.revision} approved_by`);

      const insertedRev = await client.query(
        `INSERT INTO document_revisions (
           document_id, revision, status, owner_id, reason_for_change,
           summary, effective_date, approved_by, approved_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (document_id, revision) DO NOTHING
         RETURNING id`,
        [
          documentId,
          rev.revision,
          rev.status,
          ownerId,
          rev.reason_for_change,
          rev.summary,
          rev.effective_date,
          approvedBy,
          rev.approved_at,
        ]
      );

      if (insertedRev.rows[0]) {
        revisionsInserted += 1;
        await insertAuditLog(client, {
          entityType: 'document_revision',
          entityId: insertedRev.rows[0].id,
          action: 'SEEDED',
          actorId: approvedBy || ownerId,
          fromStatus: null,
          toStatus: rev.status,
          eSigned: Boolean(approvedBy),
          comment: `Seeded ${doc.number} rev ${rev.revision}`,
        });
      }
    }
  }

  for (const capa of capasPayload.capas) {
    const ownerId = resolveUserId(capa.owner, `${capa.number} owner`);
    const raisedById = resolveUserId(capa.raised_by, `${capa.number} raised_by`);

    const insertedCapa = await client.query(
      `INSERT INTO capas (
         number, source, title, description, owner_id, raised_by,
         raised_on, due_date, status, root_cause, action
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (number) DO NOTHING
       RETURNING id`,
      [
        capa.number,
        capa.source,
        capa.title,
        capa.description,
        ownerId,
        raisedById,
        capa.raised_on,
        capa.due_date,
        capa.status,
        capa.root_cause,
        capa.action,
      ]
    );

    if (insertedCapa.rows[0]) {
      capasInserted += 1;
      await insertAuditLog(client, {
        entityType: 'capa',
        entityId: insertedCapa.rows[0].id,
        action: 'SEEDED',
        actorId: raisedById,
        fromStatus: null,
        toStatus: capa.status,
        eSigned: false,
        comment: `Seeded ${capa.number}`,
      });
    }
  }

  return { docsInserted, revisionsInserted, capasInserted };
}

async function seedAssignmentB(client, sampleDir, resolveUserId) {
  const devicePayload = loadJson(path.join(sampleDir, 'assignment-b', 'device.json'));
  const matrixPayload = loadJson(path.join(sampleDir, 'assignment-b', 'risk-matrix.json'));
  const hazardsPayload = loadJson(path.join(sampleDir, 'assignment-b', 'hazards.json'));

  const engineerId = resolveUserId('engineer@eqms.local', 'Assignment B engineer');
  const reviewerId = resolveUserId('reviewer@eqms.local', 'Assignment B reviewer');

  let devicesInserted = 0;
  let matrixCellsInserted = 0;
  let hazardsInserted = 0;
  let controlsInserted = 0;

  const dev = devicePayload.device;
  const insertedDevice = await client.query(
    `INSERT INTO devices (code, name, intended_use, device_class, created_by)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (code) DO NOTHING
     RETURNING id`,
    [dev.code, dev.name, dev.intended_use, dev.class, engineerId]
  );

  let deviceId = insertedDevice.rows[0]?.id;
  if (deviceId) {
    devicesInserted += 1;
  } else {
    const existingDevice = await client.query('SELECT id FROM devices WHERE code = $1', [dev.code]);
    deviceId = existingDevice.rows[0].id;
  }

  for (let sIdx = 0; sIdx < matrixPayload.matrix.length; sIdx += 1) {
    const row = matrixPayload.matrix[sIdx];
    for (let pIdx = 0; pIdx < row.length; pIdx += 1) {
      const insertedCell = await client.query(
        `INSERT INTO risk_matrix_cells (severity, probability, level)
         VALUES ($1, $2, $3)
         ON CONFLICT (severity, probability) DO NOTHING
         RETURNING severity`,
        [sIdx + 1, pIdx + 1, row[pIdx]]
      );
      if (insertedCell.rows[0]) matrixCellsInserted += 1;
    }
  }

  for (const h of hazardsPayload.hazards) {
    const insertedHazard = await client.query(
      `INSERT INTO hazards (
         code, device_id, category, hazard, sequence_of_events,
         hazardous_situation, harm, initial_severity, initial_probability,
         residual_severity, residual_probability, status, owner_id
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       ON CONFLICT (code) DO NOTHING
       RETURNING id`,
      [
        h.id,
        deviceId,
        h.category,
        h.hazard,
        h.sequence_of_events,
        h.hazardous_situation,
        h.harm,
        h.initial_severity,
        h.initial_probability,
        h.residual_severity ?? null,
        h.residual_probability ?? null,
        'Open',
        engineerId,
      ]
    );

    let hazardId = insertedHazard.rows[0]?.id;
    if (hazardId) {
      hazardsInserted += 1;
      await insertAuditLog(client, {
        entityType: 'hazard',
        entityId: hazardId,
        action: 'SEEDED',
        actorId: engineerId,
        fromStatus: null,
        toStatus: 'Open',
        eSigned: false,
        comment: `Seeded ${h.id}`,
      });
    } else {
      const existingHazard = await client.query('SELECT id FROM hazards WHERE code = $1', [h.id]);
      hazardId = existingHazard.rows[0].id;
    }

    for (const c of h.controls || []) {
      const isVerified = c.result === 'Pass' || c.result === 'Fail';
      const insertedControl = await client.query(
        `INSERT INTO risk_controls (
           hazard_id, description, type, verification_test_id, result, verified_by, verified_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (hazard_id, verification_test_id) DO NOTHING
         RETURNING id`,
        [
          hazardId,
          c.description,
          c.type,
          c.verification_test_id,
          c.result ?? null,
          isVerified ? reviewerId : null,
          isVerified ? new Date().toISOString() : null,
        ]
      );

      if (insertedControl.rows[0]) {
        controlsInserted += 1;
        await insertAuditLog(client, {
          entityType: 'risk_control',
          entityId: insertedControl.rows[0].id,
          action: 'SEEDED',
          actorId: isVerified ? reviewerId : engineerId,
          fromStatus: null,
          toStatus: c.result || 'Pending',
          eSigned: false,
          comment: `Seeded control ${c.verification_test_id} on ${h.id}`,
        });
      }
    }
  }

  return { devicesInserted, matrixCellsInserted, hazardsInserted, controlsInserted };
}

async function seedSample() {
  const sampleDir = resolveSampleDir();
  const { rows: userRows } = await db.query('SELECT id, email FROM users');
  const userIdByEmail = new Map(userRows.map((u) => [u.email.toLowerCase(), u.id]));

  const resolveUserId = (email, contextLabel) => {
    if (!email) return null;
    const id = userIdByEmail.get(String(email).toLowerCase());
    if (!id) {
      throw new Error(`Missing seed user "${email}" referenced by ${contextLabel}. Run npm run seed first.`);
    }
    return id;
  };

  let summary;
  await db.transaction(async (client) => {
    const a = await seedAssignmentA(client, sampleDir, resolveUserId);
    const b = await seedAssignmentB(client, sampleDir, resolveUserId);
    summary = { ...a, ...b };
  });

  console.log(
    `seeded sample data (A: ${summary.docsInserted} docs, ${summary.revisionsInserted} revs, ${summary.capasInserted} capas; B: ${summary.devicesInserted} devices, ${summary.matrixCellsInserted} matrix cells, ${summary.hazardsInserted} hazards, ${summary.controlsInserted} controls)`
  );
  return summary;
}

if (require.main === module) {
  seedSample()
    .then(() => db.pool.end())
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}

module.exports = { seedSample };
