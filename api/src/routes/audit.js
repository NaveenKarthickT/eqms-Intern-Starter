const express = require('express');
const db = require('../db');
const { requireAuth } = require('../auth');
const { ROLES } = require('../roles');
const { httpError } = require('../utils/http');

const router = express.Router();

const TRACK_A_ENTITIES = ['document_revision', 'capa'];
const TRACK_B_ENTITIES = ['hazard', 'risk_control', 'device'];

router.get('/', requireAuth, async (req, res, next) => {
  try {
    let limit = 15;
    if (req.query.limit !== undefined && req.query.limit !== '') {
      const parsed = Number(req.query.limit);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
        throw httpError(400, 'limit must be an integer between 1 and 100');
      }
      limit = parsed;
    }

    let allowedEntities;
    if (req.user.role === ROLES.ADMIN) {
      allowedEntities = [...TRACK_A_ENTITIES, ...TRACK_B_ENTITIES];
    } else if ([ROLES.AUTHOR, ROLES.APPROVER, ROLES.QUALITY_MANAGER].includes(req.user.role)) {
      allowedEntities = TRACK_A_ENTITIES;
    } else {
      allowedEntities = TRACK_B_ENTITIES;
    }

    const { rows } = await db.query(
      `SELECT l.id, l.entity_type, l.entity_id, l.action, l.actor_id,
              u.name AS actor_name, u.email AS actor_email, u.role AS actor_role,
              l.from_status, l.to_status, l.e_signed, l.comment, l.created_at
       FROM audit_logs l
       JOIN users u ON u.id = l.actor_id
       WHERE l.entity_type = ANY($1::text[])
       ORDER BY l.created_at DESC, l.id DESC
       LIMIT $2`,
      [allowedEntities, limit]
    );

    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
