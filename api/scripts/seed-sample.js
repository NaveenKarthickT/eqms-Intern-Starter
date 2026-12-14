// Idempotent sample data seeder for Assignment A (Document Control & CAPA).
// Safe to run repeatedly across container restarts without duplicating records.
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

async function seedSample() {
  const sampleDir = resolveSampleDir();
  const docsPayload = loadJson(path.join(sampleDir, 'assignment-a', 'documents.json'));
  const capasPayload = loadJson(path.join(sampleDir, 'assignment-a', 'capas.json'));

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

  let docsInserted = 0;
  let revisionsInserted = 0;
  let capasInserted = 0;

  await db.transaction(async (client) => {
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
          await client.query(
            `INSERT INTO audit_logs (entity_type, entity_id, action, actor_id, from_status, to_status, e_signed, comment)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [
              'document_revision',
              insertedRev.rows[0].id,
              'SEEDED',
              approvedBy || ownerId,
              null,
              rev.status,
              Boolean(approvedBy),
              `Seeded ${doc.number} rev ${rev.revision}`,
            ]
          );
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
        await client.query(
          `INSERT INTO audit_logs (entity_type, entity_id, action, actor_id, from_status, to_status, e_signed, comment)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            'capa',
            insertedCapa.rows[0].id,
            'SEEDED',
            raisedById,
            null,
            capa.status,
            false,
            `Seeded ${capa.number}`,
          ]
        );
      }
    }
  });

  console.log(
    `seeded Assignment A sample data (inserted: ${docsInserted} documents, ${revisionsInserted} revisions, ${capasInserted} capas)`
  );
  return { docsInserted, revisionsInserted, capasInserted };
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
