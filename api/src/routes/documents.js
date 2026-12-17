const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../auth');
const { ROLES } = require('../roles');
const {
  httpError,
  parseId,
  requireText,
  optionalText,
  parseListQuery,
  requireValidESignature,
  recordAudit,
} = require('../utils/http');

const router = express.Router();

const TRACK_A_ROLES = [ROLES.AUTHOR, ROLES.APPROVER, ROLES.QUALITY_MANAGER, ROLES.ADMIN];
const AUTHOR_ROLES = [ROLES.AUTHOR, ROLES.QUALITY_MANAGER, ROLES.ADMIN];
const APPROVE_ROLES = [ROLES.APPROVER, ROLES.ADMIN];
const OBSOLETE_ROLES = [ROLES.APPROVER, ROLES.QUALITY_MANAGER, ROLES.ADMIN];

const DOC_TYPES = ['SOP', 'Form'];
const DOC_STATUSES = ['Draft', 'In review', 'Effective', 'Obsolete'];
const DOC_SORT_COLUMNS = {
  number: 'd.number',
  title: 'd.title',
  type: 'd.type',
  status: 'latest.status',
  created_at: 'd.created_at',
};

async function getDocumentDetail(documentId) {
  const { rows: docRows } = await db.query(
    `SELECT d.id, d.number, d.title, d.type, d.created_by, d.created_at,
            u.name AS created_by_name, u.email AS created_by_email
     FROM documents d
     JOIN users u ON u.id = d.created_by
     WHERE d.id = $1`,
    [documentId]
  );
  if (!docRows[0]) return null;

  const { rows: revisions } = await db.query(
    `SELECT r.id, r.document_id, r.revision, r.status, r.owner_id,
            o.name AS owner_name, o.email AS owner_email,
            r.reason_for_change, r.summary, r.effective_date,
            r.approved_by, a.name AS approved_by_name, a.email AS approved_by_email,
            r.approved_at, r.created_at
     FROM document_revisions r
     JOIN users o ON o.id = r.owner_id
     LEFT JOIN users a ON a.id = r.approved_by
     WHERE r.document_id = $1
     ORDER BY r.revision DESC`,
    [documentId]
  );

  const revIds = revisions.map((r) => r.id);
  let auditLogs = [];
  if (revIds.length > 0) {
    const { rows: logs } = await db.query(
      `SELECT l.id, l.entity_type, l.entity_id, l.action, l.actor_id,
              u.name AS actor_name, u.email AS actor_email, u.role AS actor_role,
              l.from_status, l.to_status, l.e_signed, l.comment, l.created_at
       FROM audit_logs l
       JOIN users u ON u.id = l.actor_id
       WHERE l.entity_type = 'document_revision' AND l.entity_id = ANY($1::int[])
       ORDER BY l.created_at ASC, l.id ASC`,
      [revIds]
    );
    auditLogs = logs;
  }

  return { ...docRows[0], revisions, audit_logs: auditLogs };
}

router.get('/', requireAuth, requireRole(...TRACK_A_ROLES), async (req, res, next) => {
  try {
    const { status, type } = req.query;
    const { orderBySql, limit, offset, search } = parseListQuery(req.query, DOC_SORT_COLUMNS, 'number', 'ASC');
    const conditions = [];
    const params = [];

    if (type) {
      if (!DOC_TYPES.includes(type)) throw httpError(400, `Invalid document type: ${type}`);
      params.push(type);
      conditions.push(`d.type = $${params.length}`);
    }
    if (status) {
      if (!DOC_STATUSES.includes(status)) throw httpError(400, `Invalid document status: ${status}`);
      params.push(status);
      conditions.push(`latest.status = $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      conditions.push(`(d.number ILIKE $${idx} OR d.title ILIKE $${idx} OR u.name ILIKE $${idx})`);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const paginationParams = [...params];
    let limitClause = '';
    if (limit !== null) {
      paginationParams.push(limit);
      limitClause += ` LIMIT $${paginationParams.length}`;
    }
    if (offset > 0) {
      paginationParams.push(offset);
      limitClause += ` OFFSET $${paginationParams.length}`;
    }

    const { rows } = await db.query(
      `SELECT d.id, d.number, d.title, d.type, d.created_at,
              latest.id AS latest_revision_id,
              latest.revision AS latest_revision,
              latest.status AS latest_status,
              latest.effective_date AS latest_effective_date,
              latest.owner_id AS latest_owner_id,
              u.name AS latest_owner_name,
              u.email AS latest_owner_email,
              eff.revision AS effective_revision
       FROM documents d
       JOIN LATERAL (
         SELECT * FROM document_revisions r
         WHERE r.document_id = d.id
         ORDER BY r.revision DESC
         LIMIT 1
       ) latest ON true
       JOIN users u ON u.id = latest.owner_id
       LEFT JOIN document_revisions eff
         ON eff.document_id = d.id AND eff.status = 'Effective'
       ${where}
       ORDER BY ${orderBySql}${limitClause}`,
      paginationParams
    );
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

router.get('/:id', requireAuth, requireRole(...TRACK_A_ROLES), async (req, res, next) => {
  try {
    const docId = parseId(req.params.id, 'document id');
    const detail = await getDocumentDetail(docId);
    if (!detail) throw httpError(404, 'Document not found');
    return res.json(detail);
  } catch (err) {
    return next(err);
  }
});

router.post('/', requireAuth, requireRole(...AUTHOR_ROLES), async (req, res, next) => {
  try {
    const number = requireText(req.body?.number, 'number').toUpperCase();
    const title = requireText(req.body?.title, 'title');
    const type = requireText(req.body?.type, 'type');
    if (!DOC_TYPES.includes(type)) {
      throw httpError(400, `type must be one of: ${DOC_TYPES.join(', ')}`);
    }
    const reasonForChange = optionalText(req.body?.reason_for_change) || 'First issue';
    const summary = requireText(req.body?.summary, 'summary');

    const createdId = await db.transaction(async (client) => {
      const existing = await client.query('SELECT id FROM documents WHERE number = $1', [number]);
      if (existing.rows[0]) {
        throw httpError(409, `Document number ${number} already exists`);
      }

      const { rows: docRows } = await client.query(
        `INSERT INTO documents (number, title, type, created_by)
         VALUES ($1, $2, $3, $4)
         RETURNING id`,
        [number, title, type, req.user.id]
      );
      const docId = docRows[0].id;

      const { rows: revRows } = await client.query(
        `INSERT INTO document_revisions (document_id, revision, status, owner_id, reason_for_change, summary)
         VALUES ($1, 1, 'Draft', $2, $3, $4)
         RETURNING id`,
        [docId, req.user.id, reasonForChange, summary]
      );

      await recordAudit(client, {
        entityType: 'document_revision',
        entityId: revRows[0].id,
        action: 'CREATED',
        actorId: req.user.id,
        fromStatus: null,
        toStatus: 'Draft',
        comment: `Created ${number} rev 1`,
      });

      return docId;
    });

    const detail = await getDocumentDetail(createdId);
    return res.status(201).json(detail);
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/revisions', requireAuth, requireRole(...AUTHOR_ROLES), async (req, res, next) => {
  try {
    const docId = parseId(req.params.id, 'document id');
    const reasonForChange = requireText(req.body?.reason_for_change, 'reason_for_change');
    const summary = requireText(req.body?.summary, 'summary');

    const revId = await db.transaction(async (client) => {
      const { rows: docRows } = await client.query('SELECT id, number FROM documents WHERE id = $1 FOR UPDATE', [
        docId,
      ]);
      if (!docRows[0]) throw httpError(404, 'Document not found');

      const { rows: revRows } = await client.query(
        'SELECT id, revision, status FROM document_revisions WHERE document_id = $1 ORDER BY revision DESC',
        [docId]
      );
      const active = revRows.find((r) => r.status === 'Draft' || r.status === 'In review');
      if (active) {
        throw httpError(409, `Cannot create new revision while revision ${active.revision} is ${active.status}`);
      }

      const nextRev = (revRows[0]?.revision || 0) + 1;
      const { rows: inserted } = await client.query(
        `INSERT INTO document_revisions (document_id, revision, status, owner_id, reason_for_change, summary)
         VALUES ($1, $2, 'Draft', $3, $4, $5)
         RETURNING id`,
        [docId, nextRev, req.user.id, reasonForChange, summary]
      );

      await recordAudit(client, {
        entityType: 'document_revision',
        entityId: inserted[0].id,
        action: 'REVISION_CREATED',
        actorId: req.user.id,
        fromStatus: null,
        toStatus: 'Draft',
        comment: `Created ${docRows[0].number} rev ${nextRev}`,
      });

      return inserted[0].id;
    });

    const detail = await getDocumentDetail(docId);
    return res.status(201).json({ created_revision_id: revId, document: detail });
  } catch (err) {
    return next(err);
  }
});

router.patch('/revisions/:revId', requireAuth, requireRole(...AUTHOR_ROLES), async (req, res, next) => {
  try {
    const revId = parseId(req.params.revId, 'revision id');
    const title = req.body?.title !== undefined ? requireText(req.body.title, 'title') : null;
    const reasonForChange =
      req.body?.reason_for_change !== undefined
        ? requireText(req.body.reason_for_change, 'reason_for_change')
        : null;
    const summary = req.body?.summary !== undefined ? requireText(req.body.summary, 'summary') : null;

    if (!title && !reasonForChange && !summary) {
      throw httpError(400, 'At least one field (title, reason_for_change, summary) must be provided');
    }

    const documentId = await db.transaction(async (client) => {
      const { rows } = await client.query(
        'SELECT id, document_id, status, owner_id FROM document_revisions WHERE id = $1 FOR UPDATE',
        [revId]
      );
      const rev = rows[0];
      if (!rev) throw httpError(404, 'Document revision not found');
      if (rev.status !== 'Draft') {
        throw httpError(409, `Only Draft revisions can be edited (current status: ${rev.status})`);
      }
      if (req.user.role === ROLES.AUTHOR && rev.owner_id !== req.user.id) {
        throw httpError(403, 'Authors can only edit their own Draft revisions');
      }

      if (title) {
        await client.query('UPDATE documents SET title = $1 WHERE id = $2', [title, rev.document_id]);
      }
      await client.query(
        `UPDATE document_revisions
         SET reason_for_change = COALESCE($1, reason_for_change),
             summary = COALESCE($2, summary)
         WHERE id = $3`,
        [reasonForChange, summary, revId]
      );

      await recordAudit(client, {
        entityType: 'document_revision',
        entityId: revId,
        action: 'UPDATED',
        actorId: req.user.id,
        fromStatus: 'Draft',
        toStatus: 'Draft',
        comment: 'Updated draft fields',
      });

      return rev.document_id;
    });

    return res.json(await getDocumentDetail(documentId));
  } catch (err) {
    return next(err);
  }
});

router.post('/revisions/:revId/submit', requireAuth, requireRole(...AUTHOR_ROLES), async (req, res, next) => {
  try {
    const revId = parseId(req.params.revId, 'revision id');

    const documentId = await db.transaction(async (client) => {
      const { rows } = await client.query(
        'SELECT id, document_id, status, owner_id, reason_for_change, summary FROM document_revisions WHERE id = $1 FOR UPDATE',
        [revId]
      );
      const rev = rows[0];
      if (!rev) throw httpError(404, 'Document revision not found');
      if (rev.status !== 'Draft') {
        throw httpError(409, `Only Draft revisions can be submitted for review (current status: ${rev.status})`);
      }
      if (req.user.role === ROLES.AUTHOR && rev.owner_id !== req.user.id) {
        throw httpError(403, 'Authors can only submit their own Draft revisions');
      }
      if (!rev.reason_for_change?.trim() || !rev.summary?.trim()) {
        throw httpError(400, 'reason_for_change and summary are required before submitting');
      }

      await client.query("UPDATE document_revisions SET status = 'In review' WHERE id = $1", [revId]);

      await recordAudit(client, {
        entityType: 'document_revision',
        entityId: revId,
        action: 'SUBMITTED_FOR_REVIEW',
        actorId: req.user.id,
        fromStatus: 'Draft',
        toStatus: 'In review',
      });

      return rev.document_id;
    });

    return res.json(await getDocumentDetail(documentId));
  } catch (err) {
    return next(err);
  }
});

router.post('/revisions/:revId/reject', requireAuth, requireRole(...APPROVE_ROLES), async (req, res, next) => {
  try {
    const revId = parseId(req.params.revId, 'revision id');
    const comment = requireText(req.body?.comment, 'comment');

    const documentId = await db.transaction(async (client) => {
      const { rows } = await client.query(
        'SELECT id, document_id, status FROM document_revisions WHERE id = $1 FOR UPDATE',
        [revId]
      );
      const rev = rows[0];
      if (!rev) throw httpError(404, 'Document revision not found');
      if (rev.status !== 'In review') {
        throw httpError(409, `Only In review revisions can be returned to Draft (current status: ${rev.status})`);
      }

      await client.query("UPDATE document_revisions SET status = 'Draft' WHERE id = $1", [revId]);
      await recordAudit(client, {
        entityType: 'document_revision',
        entityId: revId,
        action: 'REJECTED_TO_DRAFT',
        actorId: req.user.id,
        fromStatus: 'In review',
        toStatus: 'Draft',
        comment,
      });

      return rev.document_id;
    });

    return res.json(await getDocumentDetail(documentId));
  } catch (err) {
    return next(err);
  }
});

router.post('/revisions/:revId/approve', requireAuth, requireRole(...APPROVE_ROLES), async (req, res, next) => {
  try {
    const revId = parseId(req.params.revId, 'revision id');
    const password = req.body?.password;
    const effectiveDate = optionalText(req.body?.effective_date);
    const comment = optionalText(req.body?.comment);

    if (effectiveDate && !/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)) {
      throw httpError(400, 'effective_date must be YYYY-MM-DD');
    }

    // Check existence, state, and self-approval before verifying password, or verify inside flow
    const { rows: preRows } = await db.query(
      'SELECT id, document_id, status, owner_id FROM document_revisions WHERE id = $1',
      [revId]
    );
    const preRev = preRows[0];
    if (!preRev) throw httpError(404, 'Document revision not found');
    if (preRev.status !== 'In review') {
      throw httpError(409, `Only In review revisions can be approved (current status: ${preRev.status})`);
    }
    if (preRev.owner_id === req.user.id) {
      throw httpError(403, 'Self-approval is prohibited: document owner cannot approve their own revision');
    }

    await requireValidESignature(req.user.id, password);

    const documentId = await db.transaction(async (client) => {
      const { rows } = await client.query(
        'SELECT id, document_id, status, owner_id FROM document_revisions WHERE id = $1 FOR UPDATE',
        [revId]
      );
      const rev = rows[0];
      if (!rev) throw httpError(404, 'Document revision not found');
      if (rev.status !== 'In review') {
        throw httpError(409, `Only In review revisions can be approved (current status: ${rev.status})`);
      }
      if (rev.owner_id === req.user.id) {
        throw httpError(403, 'Self-approval is prohibited: document owner cannot approve their own revision');
      }

      const { rows: superseded } = await client.query(
        `UPDATE document_revisions
         SET status = 'Obsolete'
         WHERE document_id = $1 AND status = 'Effective' AND id <> $2
         RETURNING id, revision`,
        [rev.document_id, revId]
      );
      for (const oldRev of superseded) {
        await recordAudit(client, {
          entityType: 'document_revision',
          entityId: oldRev.id,
          action: 'SUPERSEDED',
          actorId: req.user.id,
          fromStatus: 'Effective',
          toStatus: 'Obsolete',
          eSigned: true,
          comment: `Superseded by revision approval`,
        });
      }

      await client.query(
        `UPDATE document_revisions
         SET status = 'Effective',
             approved_by = $1,
             approved_at = now(),
             effective_date = COALESCE($2::date, CURRENT_DATE)
         WHERE id = $3`,
        [req.user.id, effectiveDate, revId]
      );

      await recordAudit(client, {
        entityType: 'document_revision',
        entityId: revId,
        action: 'APPROVED',
        actorId: req.user.id,
        fromStatus: 'In review',
        toStatus: 'Effective',
        eSigned: true,
        comment: comment || 'Electronic signature approval',
      });

      return rev.document_id;
    });

    return res.json(await getDocumentDetail(documentId));
  } catch (err) {
    return next(err);
  }
});

router.post('/revisions/:revId/obsolete', requireAuth, requireRole(...OBSOLETE_ROLES), async (req, res, next) => {
  try {
    const revId = parseId(req.params.revId, 'revision id');
    const comment = optionalText(req.body?.comment) || 'Marked obsolete';

    const documentId = await db.transaction(async (client) => {
      const { rows } = await client.query(
        'SELECT id, document_id, status FROM document_revisions WHERE id = $1 FOR UPDATE',
        [revId]
      );
      const rev = rows[0];
      if (!rev) throw httpError(404, 'Document revision not found');
      if (rev.status !== 'Effective') {
        throw httpError(409, `Only Effective revisions can be marked Obsolete (current status: ${rev.status})`);
      }

      await client.query("UPDATE document_revisions SET status = 'Obsolete' WHERE id = $1", [revId]);
      await recordAudit(client, {
        entityType: 'document_revision',
        entityId: revId,
        action: 'OBSOLETED',
        actorId: req.user.id,
        fromStatus: 'Effective',
        toStatus: 'Obsolete',
        comment,
      });

      return rev.document_id;
    });

    return res.json(await getDocumentDetail(documentId));
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
