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
const CAPA_MANAGE_ROLES = [ROLES.QUALITY_MANAGER, ROLES.ADMIN];

const CAPA_SOURCES = ['Complaint', 'Internal audit', 'Internal'];
const CAPA_STATUSES = ['Open', 'Root cause found', 'Closed'];
const CAPA_SORT_COLUMNS = {
  number: 'c.number',
  title: 'c.title',
  status: 'c.status',
  due_date: 'c.due_date',
  created_at: 'c.created_at',
};

async function getCapaDetail(capaId) {
  const { rows } = await db.query(
    `SELECT c.id, c.number, c.source, c.title, c.description,
            c.owner_id, o.name AS owner_name, o.email AS owner_email,
            c.raised_by, r.name AS raised_by_name, r.email AS raised_by_email,
            c.raised_on, c.due_date, c.status, c.root_cause, c.action,
            c.closed_by, cb.name AS closed_by_name, cb.email AS closed_by_email,
            c.closed_at, c.created_at
     FROM capas c
     JOIN users o ON o.id = c.owner_id
     JOIN users r ON r.id = c.raised_by
     LEFT JOIN users cb ON cb.id = c.closed_by
     WHERE c.id = $1`,
    [capaId]
  );
  if (!rows[0]) return null;

  const { rows: auditLogs } = await db.query(
    `SELECT l.id, l.entity_type, l.entity_id, l.action, l.actor_id,
            u.name AS actor_name, u.email AS actor_email, u.role AS actor_role,
            l.from_status, l.to_status, l.e_signed, l.comment, l.created_at
     FROM audit_logs l
     JOIN users u ON u.id = l.actor_id
     WHERE l.entity_type = 'capa' AND l.entity_id = $1
     ORDER BY l.created_at ASC, l.id ASC`,
    [capaId]
  );

  return { ...rows[0], audit_logs: auditLogs };
}

router.get('/', requireAuth, requireRole(...TRACK_A_ROLES), async (req, res, next) => {
  try {
    const { status, source } = req.query;
    const { orderBySql, limit, offset, search } = parseListQuery(req.query, CAPA_SORT_COLUMNS, 'number', 'ASC');
    const conditions = [];
    const params = [];

    if (status) {
      if (!CAPA_STATUSES.includes(status)) throw httpError(400, `Invalid CAPA status: ${status}`);
      params.push(status);
      conditions.push(`c.status = $${params.length}`);
    }
    if (source) {
      if (!CAPA_SOURCES.includes(source)) throw httpError(400, `Invalid CAPA source: ${source}`);
      params.push(source);
      conditions.push(`c.source = $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      conditions.push(`(c.number ILIKE $${idx} OR c.title ILIKE $${idx} OR o.name ILIKE $${idx})`);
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
      `SELECT c.id, c.number, c.source, c.title, c.description,
              c.owner_id, o.name AS owner_name, o.email AS owner_email,
              c.raised_by, r.name AS raised_by_name, r.email AS raised_by_email,
              c.raised_on, c.due_date, c.status, c.root_cause, c.action,
              c.closed_by, c.closed_at, c.created_at
       FROM capas c
       JOIN users o ON o.id = c.owner_id
       JOIN users r ON r.id = c.raised_by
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
    const capaId = parseId(req.params.id, 'CAPA id');
    const detail = await getCapaDetail(capaId);
    if (!detail) throw httpError(404, 'CAPA not found');
    return res.json(detail);
  } catch (err) {
    return next(err);
  }
});

router.post('/', requireAuth, requireRole(...TRACK_A_ROLES), async (req, res, next) => {
  try {
    const number = requireText(req.body?.number, 'number').toUpperCase();
    const source = requireText(req.body?.source, 'source');
    if (!CAPA_SOURCES.includes(source)) {
      throw httpError(400, `source must be one of: ${CAPA_SOURCES.join(', ')}`);
    }
    const title = requireText(req.body?.title, 'title');
    const description = requireText(req.body?.description, 'description');
    const dueDate = requireText(req.body?.due_date, 'due_date');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
      throw httpError(400, 'due_date must be YYYY-MM-DD');
    }

    const ownerId = req.body?.owner_id ? parseId(req.body.owner_id, 'owner_id') : req.user.id;

    const createdId = await db.transaction(async (client) => {
      const { rows: existing } = await client.query('SELECT id FROM capas WHERE number = $1', [number]);
      if (existing[0]) throw httpError(409, `CAPA number ${number} already exists`);

      const { rows: ownerRows } = await client.query('SELECT id FROM users WHERE id = $1', [ownerId]);
      if (!ownerRows[0]) throw httpError(400, 'Specified owner_id does not exist');

      const { rows: inserted } = await client.query(
        `INSERT INTO capas (number, source, title, description, owner_id, raised_by, due_date, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7::date, 'Open')
         RETURNING id`,
        [number, source, title, description, ownerId, req.user.id, dueDate]
      );

      await recordAudit(client, {
        entityType: 'capa',
        entityId: inserted[0].id,
        action: 'CREATED',
        actorId: req.user.id,
        fromStatus: null,
        toStatus: 'Open',
        comment: `Created ${number}`,
      });

      return inserted[0].id;
    });

    return res.status(201).json(await getCapaDetail(createdId));
  } catch (err) {
    return next(err);
  }
});

router.patch('/:id', requireAuth, requireRole(...CAPA_MANAGE_ROLES), async (req, res, next) => {
  try {
    const capaId = parseId(req.params.id, 'CAPA id');
    const hasRootCause = req.body?.root_cause !== undefined;
    const hasAction = req.body?.action !== undefined;
    const hasDueDate = req.body?.due_date !== undefined;
    const hasOwnerId = req.body?.owner_id !== undefined;

    if (!hasRootCause && !hasAction && !hasDueDate && !hasOwnerId) {
      throw httpError(400, 'Provide at least one field to update (root_cause, action, due_date, owner_id)');
    }

    const rootCause = hasRootCause ? optionalText(req.body.root_cause) : undefined;
    const actionText = hasAction ? optionalText(req.body.action) : undefined;
    const dueDate = hasDueDate ? requireText(req.body.due_date, 'due_date') : undefined;
    const ownerId = hasOwnerId ? parseId(req.body.owner_id, 'owner_id') : undefined;

    if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
      throw httpError(400, 'due_date must be YYYY-MM-DD');
    }

    await db.transaction(async (client) => {
      const { rows } = await client.query('SELECT * FROM capas WHERE id = $1 FOR UPDATE', [capaId]);
      const capa = rows[0];
      if (!capa) throw httpError(404, 'CAPA not found');
      if (capa.status === 'Closed') {
        throw httpError(409, 'Closed CAPAs cannot be modified');
      }

      if (ownerId) {
        const { rows: uRows } = await client.query('SELECT id FROM users WHERE id = $1', [ownerId]);
        if (!uRows[0]) throw httpError(400, 'Specified owner_id does not exist');
      }

      const nextRootCause = hasRootCause ? rootCause : capa.root_cause;
      const nextAction = hasAction ? actionText : capa.action;

      if (capa.status === 'Root cause found' && !nextRootCause) {
        throw httpError(400, 'root_cause cannot be cleared once status is Root cause found');
      }
      if (capa.status === 'Open' && hasAction && nextAction && !nextRootCause) {
        throw httpError(409, 'Record root_cause before recording corrective/preventive action');
      }

      const nextStatus =
        capa.status === 'Open' && nextRootCause ? 'Root cause found' : capa.status;

      await client.query(
        `UPDATE capas
         SET root_cause = $1,
             action = $2,
             due_date = COALESCE($3::date, due_date),
             owner_id = COALESCE($4, owner_id),
             status = $5
         WHERE id = $6`,
        [nextRootCause, nextAction, dueDate || null, ownerId || null, nextStatus, capaId]
      );

      await recordAudit(client, {
        entityType: 'capa',
        entityId: capaId,
        action: nextStatus !== capa.status ? 'ROOT_CAUSE_RECORDED' : 'UPDATED',
        actorId: req.user.id,
        fromStatus: capa.status,
        toStatus: nextStatus,
        comment: hasAction && nextAction ? 'Updated CAPA investigation / action' : 'Updated CAPA details',
      });
    });

    return res.json(await getCapaDetail(capaId));
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/close', requireAuth, requireRole(...CAPA_MANAGE_ROLES), async (req, res, next) => {
  try {
    const capaId = parseId(req.params.id, 'CAPA id');
    const password = req.body?.password;
    const bodyAction = req.body?.action !== undefined ? optionalText(req.body.action) : undefined;
    const comment = optionalText(req.body?.comment);

    const { rows: preRows } = await db.query('SELECT * FROM capas WHERE id = $1', [capaId]);
    const preCapa = preRows[0];
    if (!preCapa) throw httpError(404, 'CAPA not found');
    if (preCapa.status === 'Closed') {
      throw httpError(409, 'CAPA is already Closed');
    }
    if (preCapa.status === 'Open') {
      throw httpError(409, 'Root cause must be recorded before closing CAPA');
    }

    const effectiveAction = bodyAction !== undefined ? bodyAction : optionalText(preCapa.action);
    if (!optionalText(preCapa.root_cause) || !effectiveAction) {
      throw httpError(400, 'Both root_cause and action are required before closing a CAPA');
    }

    await requireValidESignature(req.user.id, password);

    await db.transaction(async (client) => {
      const { rows } = await client.query('SELECT * FROM capas WHERE id = $1 FOR UPDATE', [capaId]);
      const capa = rows[0];
      if (!capa) throw httpError(404, 'CAPA not found');
      if (capa.status === 'Closed') throw httpError(409, 'CAPA is already Closed');
      if (capa.status === 'Open') throw httpError(409, 'Root cause must be recorded before closing CAPA');

      const finalAction = bodyAction !== undefined ? bodyAction : optionalText(capa.action);
      if (!optionalText(capa.root_cause) || !finalAction) {
        throw httpError(400, 'Both root_cause and action are required before closing a CAPA');
      }

      await client.query(
        `UPDATE capas
         SET status = 'Closed',
             action = $1,
             closed_by = $2,
             closed_at = now()
         WHERE id = $3`,
        [finalAction, req.user.id, capaId]
      );

      await recordAudit(client, {
        entityType: 'capa',
        entityId: capaId,
        action: 'CLOSED',
        actorId: req.user.id,
        fromStatus: capa.status,
        toStatus: 'Closed',
        eSigned: true,
        comment: comment || 'CAPA verified and closed with electronic signature',
      });
    });

    return res.json(await getCapaDetail(capaId));
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
