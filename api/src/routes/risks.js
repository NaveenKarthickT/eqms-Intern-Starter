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
const {
  SEVERITY_SCALE,
  PROBABILITY_SCALE,
  MATRIX,
  scoreRisk,
  evaluateHazardClosure,
} = require('../services/riskMatrix');

const router = express.Router();

const TRACK_B_READ_ROLES = [ROLES.RISK_ENGINEER, ROLES.REVIEWER, ROLES.VIEWER, ROLES.ADMIN];
const ENGINEER_ROLES = [ROLES.RISK_ENGINEER, ROLES.ADMIN];
const VERIFY_CONTROL_ROLES = [ROLES.RISK_ENGINEER, ROLES.REVIEWER, ROLES.ADMIN];
const REVIEWER_ROLES = [ROLES.REVIEWER, ROLES.ADMIN];
const ADMIN_ROLES = [ROLES.ADMIN];

const CONTROL_TYPES = ['design', 'protective', 'information'];
const CONTROL_RESULTS = ['Pass', 'Fail'];
const HAZARD_STATUSES = ['Open', 'In review', 'Closed'];
const RISK_LEVELS = ['Acceptable', 'Not acceptable'];
const MITIGATION_STATES = ['verified_pass', 'has_fail', 'pending', 'no_controls'];
const HAZARD_SORT_COLUMNS = {
  code: 'h.code',
  category: 'h.category',
  status: 'h.status',
  initial_severity: 'h.initial_severity',
  created_at: 'h.created_at',
};

function enrichHazardRow(row, controls = null) {
  const initial_risk = scoreRisk(row.initial_severity, row.initial_probability);
  const residual_risk =
    row.residual_severity != null && row.residual_probability != null
      ? scoreRisk(row.residual_severity, row.residual_probability)
      : null;
  const base = { ...row, initial_risk, residual_risk };
  if (controls) {
    return {
      ...base,
      controls,
      closure_eligibility: evaluateHazardClosure(row, controls),
    };
  }
  return base;
}

async function getHazardDetail(hazardId) {
  const { rows } = await db.query(
    `SELECT h.*, d.code AS device_code, d.name AS device_name,
            o.name AS owner_name, o.email AS owner_email,
            cb.name AS closed_by_name, cb.email AS closed_by_email
     FROM hazards h
     JOIN devices d ON d.id = h.device_id
     LEFT JOIN users o ON o.id = h.owner_id
     LEFT JOIN users cb ON cb.id = h.closed_by
     WHERE h.id = $1`,
    [hazardId]
  );
  if (!rows[0]) return null;

  const { rows: controls } = await db.query(
    `SELECT c.*, v.name AS verified_by_name, v.email AS verified_by_email
     FROM risk_controls c
     LEFT JOIN users v ON v.id = c.verified_by
     WHERE c.hazard_id = $1
     ORDER BY c.id ASC`,
    [hazardId]
  );

  const controlIds = controls.map((c) => c.id);
  const { rows: auditLogs } = await db.query(
    `SELECT l.id, l.entity_type, l.entity_id, l.action, l.actor_id,
            u.name AS actor_name, u.email AS actor_email, u.role AS actor_role,
            l.from_status, l.to_status, l.e_signed, l.comment, l.created_at
     FROM audit_logs l
     JOIN users u ON u.id = l.actor_id
     WHERE (l.entity_type = 'hazard' AND l.entity_id = $1)
        OR (l.entity_type = 'risk_control' AND l.entity_id = ANY($2::int[]))
     ORDER BY l.created_at ASC, l.id ASC`,
    [hazardId, controlIds]
  );

  return {
    ...enrichHazardRow(rows[0], controls),
    audit_logs: auditLogs,
  };
}

router.get('/device', requireAuth, requireRole(...TRACK_B_READ_ROLES), async (req, res, next) => {
  try {
    const { rows } = await db.query('SELECT * FROM devices ORDER BY id ASC LIMIT 1');
    if (!rows[0]) throw httpError(404, 'No device registered');
    return res.json(rows[0]);
  } catch (err) {
    return next(err);
  }
});

router.get('/devices', requireAuth, requireRole(...TRACK_B_READ_ROLES), async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT d.*, COALESCE(COUNT(h.id), 0)::int AS hazard_count
       FROM devices d
       LEFT JOIN hazards h ON h.device_id = d.id
       GROUP BY d.id
       ORDER BY d.id ASC`
    );
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

router.post('/devices', requireAuth, requireRole(...ADMIN_ROLES), async (req, res, next) => {
  try {
    const code = requireText(req.body?.code, 'code').toUpperCase();
    const name = requireText(req.body?.name, 'name');
    const intendedUse = requireText(req.body?.intended_use, 'intended_use');
    const deviceClass = requireText(req.body?.device_class, 'device_class');

    const created = await db.transaction(async (client) => {
      const { rows: existing } = await client.query('SELECT id FROM devices WHERE code = $1', [code]);
      if (existing[0]) throw httpError(409, `Device code ${code} already exists`);

      const { rows: inserted } = await client.query(
        `INSERT INTO devices (code, name, intended_use, device_class, created_by)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [code, name, intendedUse, deviceClass, req.user.id]
      );

      await recordAudit(client, {
        entityType: 'device',
        entityId: inserted[0].id,
        action: 'CREATED',
        actorId: req.user.id,
        comment: `Registered device ${code} (${name})`,
      });

      return { ...inserted[0], hazard_count: 0 };
    });

    return res.status(201).json(created);
  } catch (err) {
    return next(err);
  }
});

router.get('/matrix', requireAuth, requireRole(...TRACK_B_READ_ROLES), async (req, res, next) => {
  try {
    const { rows } = await db.query(
      'SELECT severity, probability, level FROM risk_matrix_cells ORDER BY severity ASC, probability ASC'
    );
    return res.json({
      severity: SEVERITY_SCALE,
      probability: PROBABILITY_SCALE,
      matrix: MATRIX,
      cells: rows,
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/score', requireAuth, requireRole(...TRACK_B_READ_ROLES), (req, res, next) => {
  try {
    const { severity, probability } = req.body || {};
    return res.json(scoreRisk(severity, probability));
  } catch (err) {
    return next(err);
  }
});

router.get('/hazards', requireAuth, requireRole(...TRACK_B_READ_ROLES), async (req, res, next) => {
  try {
    const { status, category, device_id: deviceIdRaw, risk_level: riskLevel, mitigation_state: mitigationState } = req.query;
    const { orderBySql, limit, offset, search } = parseListQuery(req.query, HAZARD_SORT_COLUMNS, 'code', 'ASC');
    const conditions = [];
    const params = [];

    if (deviceIdRaw) {
      const deviceId = parseId(deviceIdRaw, 'device_id');
      params.push(deviceId);
      conditions.push(`h.device_id = $${params.length}`);
    }
    if (status) {
      if (!HAZARD_STATUSES.includes(status)) throw httpError(400, `Invalid hazard status: ${status}`);
      params.push(status);
      conditions.push(`h.status = $${params.length}`);
    }
    if (category) {
      params.push(String(category).trim());
      conditions.push(`h.category = $${params.length}`);
    }
    if (riskLevel && !RISK_LEVELS.includes(riskLevel)) {
      throw httpError(400, `Invalid risk_level. Allowed: ${RISK_LEVELS.join(', ')}`);
    }
    if (mitigationState && !MITIGATION_STATES.includes(mitigationState)) {
      throw httpError(400, `Invalid mitigation_state. Allowed: ${MITIGATION_STATES.join(', ')}`);
    }
    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      conditions.push(`(h.code ILIKE $${idx} OR h.category ILIKE $${idx} OR h.hazard ILIKE $${idx} OR h.harm ILIKE $${idx})`);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const { rows } = await db.query(
      `SELECT h.*, d.code AS device_code, d.name AS device_name,
              COALESCE(COUNT(c.id), 0)::int AS control_count,
              COALESCE(COUNT(c.id) FILTER (WHERE c.result = 'Pass'), 0)::int AS passed_count,
              COALESCE(COUNT(c.id) FILTER (WHERE c.result = 'Fail'), 0)::int AS failed_count,
              COALESCE(COUNT(c.id) FILTER (WHERE c.result IS NULL), 0)::int AS pending_count
       FROM hazards h
       JOIN devices d ON d.id = h.device_id
       LEFT JOIN risk_controls c ON c.hazard_id = h.id
       ${where}
       GROUP BY h.id, d.code, d.name
       ORDER BY ${orderBySql}`,
      params
    );

    let enriched = rows.map((r) => enrichHazardRow(r));
    if (riskLevel) {
      enriched = enriched.filter((h) => (h.residual_risk || h.initial_risk).level === riskLevel);
    }
    if (mitigationState === 'verified_pass') {
      enriched = enriched.filter((h) => h.control_count > 0 && h.failed_count === 0 && h.pending_count === 0);
    } else if (mitigationState === 'has_fail') {
      enriched = enriched.filter((h) => h.failed_count > 0);
    } else if (mitigationState === 'pending') {
      enriched = enriched.filter((h) => h.pending_count > 0);
    } else if (mitigationState === 'no_controls') {
      enriched = enriched.filter((h) => h.control_count === 0);
    }

    const sliced = limit !== null ? enriched.slice(offset, offset + limit) : enriched.slice(offset);
    return res.json(sliced);
  } catch (err) {
    return next(err);
  }
});

router.get('/hazards/:id', requireAuth, requireRole(...TRACK_B_READ_ROLES), async (req, res, next) => {
  try {
    const hazardId = parseId(req.params.id, 'hazard id');
    const detail = await getHazardDetail(hazardId);
    if (!detail) throw httpError(404, 'Hazard not found');
    return res.json(detail);
  } catch (err) {
    return next(err);
  }
});

router.post('/hazards', requireAuth, requireRole(...ENGINEER_ROLES), async (req, res, next) => {
  try {
    const code = requireText(req.body?.code, 'code').toUpperCase();
    const category = requireText(req.body?.category, 'category');
    const hazard = requireText(req.body?.hazard, 'hazard');
    const sequenceOfEvents = requireText(req.body?.sequence_of_events, 'sequence_of_events');
    const hazardousSituation = requireText(req.body?.hazardous_situation, 'hazardous_situation');
    const harm = requireText(req.body?.harm, 'harm');
    const initialSeverity = req.body?.initial_severity;
    const initialProbability = req.body?.initial_probability;

    scoreRisk(initialSeverity, initialProbability);

    const createdId = await db.transaction(async (client) => {
      const { rows: existing } = await client.query('SELECT id FROM hazards WHERE code = $1', [code]);
      if (existing[0]) throw httpError(409, `Hazard code ${code} already exists`);

      const deviceId = req.body?.device_id
        ? parseId(req.body.device_id, 'device_id')
        : (await client.query('SELECT id FROM devices ORDER BY id ASC LIMIT 1')).rows[0]?.id;

      if (!deviceId) throw httpError(400, 'No device exists');
      const { rows: devCheck } = await client.query('SELECT id FROM devices WHERE id = $1', [deviceId]);
      if (!devCheck[0]) throw httpError(400, 'Specified device_id does not exist');

      const { rows: inserted } = await client.query(
        `INSERT INTO hazards (
           code, device_id, category, hazard, sequence_of_events,
           hazardous_situation, harm, initial_severity, initial_probability,
           status, owner_id
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'Open', $10)
         RETURNING id`,
        [
          code,
          deviceId,
          category,
          hazard,
          sequenceOfEvents,
          hazardousSituation,
          harm,
          initialSeverity,
          initialProbability,
          req.user.id,
        ]
      );

      await recordAudit(client, {
        entityType: 'hazard',
        entityId: inserted[0].id,
        action: 'CREATED',
        actorId: req.user.id,
        fromStatus: null,
        toStatus: 'Open',
        comment: `Created ${code}`,
      });

      return inserted[0].id;
    });

    return res.status(201).json(await getHazardDetail(createdId));
  } catch (err) {
    return next(err);
  }
});

router.patch('/hazards/:id', requireAuth, requireRole(...ENGINEER_ROLES), async (req, res, next) => {
  try {
    const hazardId = parseId(req.params.id, 'hazard id');
    const body = req.body || {};

    const hasResidualSev = body.residual_severity !== undefined;
    const hasResidualProb = body.residual_probability !== undefined;

    await db.transaction(async (client) => {
      const { rows } = await client.query('SELECT * FROM hazards WHERE id = $1 FOR UPDATE', [hazardId]);
      const current = rows[0];
      if (!current) throw httpError(404, 'Hazard not found');
      if (current.status === 'Closed') {
        throw httpError(409, 'Closed hazards cannot be modified');
      }

      const nextResidualSev = hasResidualSev ? body.residual_severity : current.residual_severity;
      const nextResidualProb = hasResidualProb ? body.residual_probability : current.residual_probability;

      if ((nextResidualSev == null) !== (nextResidualProb == null)) {
        throw httpError(400, 'Both residual_severity and residual_probability must be provided together');
      }
      if (nextResidualSev != null && nextResidualProb != null) {
        scoreRisk(nextResidualSev, nextResidualProb);
      }

      const category = body.category !== undefined ? requireText(body.category, 'category') : current.category;
      const hazardText = body.hazard !== undefined ? requireText(body.hazard, 'hazard') : current.hazard;
      const sequence =
        body.sequence_of_events !== undefined
          ? requireText(body.sequence_of_events, 'sequence_of_events')
          : current.sequence_of_events;
      const situation =
        body.hazardous_situation !== undefined
          ? requireText(body.hazardous_situation, 'hazardous_situation')
          : current.hazardous_situation;
      const harm = body.harm !== undefined ? requireText(body.harm, 'harm') : current.harm;

      await client.query(
        `UPDATE hazards
         SET category = $1,
             hazard = $2,
             sequence_of_events = $3,
             hazardous_situation = $4,
             harm = $5,
             residual_severity = $6,
             residual_probability = $7,
             updated_at = now()
         WHERE id = $8`,
        [category, hazardText, sequence, situation, harm, nextResidualSev, nextResidualProb, hazardId]
      );

      await recordAudit(client, {
        entityType: 'hazard',
        entityId: hazardId,
        action: hasResidualSev || hasResidualProb ? 'RESIDUAL_RISK_UPDATED' : 'UPDATED',
        actorId: req.user.id,
        fromStatus: current.status,
        toStatus: current.status,
        comment:
          nextResidualSev != null
            ? `Residual risk scored at S${nextResidualSev} x P${nextResidualProb}`
            : 'Updated hazard details',
      });
    });

    return res.json(await getHazardDetail(hazardId));
  } catch (err) {
    return next(err);
  }
});

router.post('/hazards/:id/controls', requireAuth, requireRole(...ENGINEER_ROLES), async (req, res, next) => {
  try {
    const hazardId = parseId(req.params.id, 'hazard id');
    const description = requireText(req.body?.description, 'description');
    const type = requireText(req.body?.type, 'type');
    if (!CONTROL_TYPES.includes(type)) {
      throw httpError(400, `type must be one of: ${CONTROL_TYPES.join(', ')}`);
    }
    const verificationTestId = requireText(req.body?.verification_test_id, 'verification_test_id');
    const result = req.body?.result ?? null;
    if (result !== null && !CONTROL_RESULTS.includes(result)) {
      throw httpError(400, `result must be Pass, Fail, or null`);
    }

    await db.transaction(async (client) => {
      const { rows: hRows } = await client.query('SELECT id, status FROM hazards WHERE id = $1 FOR UPDATE', [
        hazardId,
      ]);
      const haz = hRows[0];
      if (!haz) throw httpError(404, 'Hazard not found');
      if (haz.status === 'Closed') {
        throw httpError(409, 'Cannot add controls to a Closed hazard');
      }

      const { rows: dup } = await client.query(
        'SELECT id FROM risk_controls WHERE hazard_id = $1 AND verification_test_id = $2',
        [hazardId, verificationTestId]
      );
      if (dup[0]) {
        throw httpError(409, `Verification test ${verificationTestId} is already linked to this hazard`);
      }

      const isVerified = result !== null;
      const { rows: inserted } = await client.query(
        `INSERT INTO risk_controls (
           hazard_id, description, type, verification_test_id, result, verified_by, verified_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        [
          hazardId,
          description,
          type,
          verificationTestId,
          result,
          isVerified ? req.user.id : null,
          isVerified ? new Date().toISOString() : null,
        ]
      );

      await recordAudit(client, {
        entityType: 'risk_control',
        entityId: inserted[0].id,
        action: 'CONTROL_ADDED',
        actorId: req.user.id,
        fromStatus: null,
        toStatus: result || 'Pending',
        comment: `Added control ${verificationTestId}`,
      });
    });

    return res.status(201).json(await getHazardDetail(hazardId));
  } catch (err) {
    return next(err);
  }
});

router.patch('/controls/:controlId', requireAuth, requireRole(...VERIFY_CONTROL_ROLES), async (req, res, next) => {
  try {
    const controlId = parseId(req.params.controlId, 'control id');
    const body = req.body || {};

    if (body.result !== undefined && body.result !== null && !CONTROL_RESULTS.includes(body.result)) {
      throw httpError(400, 'result must be Pass, Fail, or null');
    }

    const hazardId = await db.transaction(async (client) => {
      const { rows } = await client.query(
        `SELECT c.*, h.status AS hazard_status
         FROM risk_controls c
         JOIN hazards h ON h.id = c.hazard_id
         WHERE c.id = $1
         FOR UPDATE`,
        [controlId]
      );
      const ctrl = rows[0];
      if (!ctrl) throw httpError(404, 'Risk control not found');
      if (ctrl.hazard_status === 'Closed') {
        throw httpError(409, 'Controls on a Closed hazard cannot be modified');
      }

      const isReviewerOnly = req.user.role === ROLES.REVIEWER;
      if (isReviewerOnly && (body.description !== undefined || body.type !== undefined || body.verification_test_id !== undefined)) {
        throw httpError(403, 'Reviewers can only record verification result on controls');
      }

      const nextResult = body.result !== undefined ? body.result : ctrl.result;
      const nextDesc = body.description !== undefined ? requireText(body.description, 'description') : ctrl.description;
      const nextType = body.type !== undefined ? requireText(body.type, 'type') : ctrl.type;
      if (!CONTROL_TYPES.includes(nextType)) {
        throw httpError(400, `type must be one of: ${CONTROL_TYPES.join(', ')}`);
      }
      const nextTestId =
        body.verification_test_id !== undefined
          ? requireText(body.verification_test_id, 'verification_test_id')
          : ctrl.verification_test_id;

      const isVerified = nextResult !== null;
      await client.query(
        `UPDATE risk_controls
         SET description = $1,
             type = $2,
             verification_test_id = $3,
             result = $4,
             verified_by = $5,
             verified_at = $6
         WHERE id = $7`,
        [
          nextDesc,
          nextType,
          nextTestId,
          nextResult,
          isVerified ? req.user.id : null,
          isVerified ? new Date().toISOString() : null,
          controlId,
        ]
      );

      await recordAudit(client, {
        entityType: 'risk_control',
        entityId: controlId,
        action: body.result !== undefined ? 'CONTROL_VERIFIED' : 'CONTROL_UPDATED',
        actorId: req.user.id,
        fromStatus: ctrl.result || 'Pending',
        toStatus: nextResult || 'Pending',
        comment: `Updated control ${nextTestId}`,
      });

      return ctrl.hazard_id;
    });

    return res.json(await getHazardDetail(hazardId));
  } catch (err) {
    return next(err);
  }
});

router.post('/hazards/:id/submit', requireAuth, requireRole(...ENGINEER_ROLES), async (req, res, next) => {
  try {
    const hazardId = parseId(req.params.id, 'hazard id');
    await db.transaction(async (client) => {
      const { rows } = await client.query('SELECT id, status FROM hazards WHERE id = $1 FOR UPDATE', [hazardId]);
      const haz = rows[0];
      if (!haz) throw httpError(404, 'Hazard not found');
      if (haz.status !== 'Open') {
        throw httpError(409, `Only Open hazards can be submitted for review (current status: ${haz.status})`);
      }

      await client.query("UPDATE hazards SET status = 'In review', updated_at = now() WHERE id = $1", [hazardId]);
      await recordAudit(client, {
        entityType: 'hazard',
        entityId: hazardId,
        action: 'SUBMITTED_FOR_REVIEW',
        actorId: req.user.id,
        fromStatus: 'Open',
        toStatus: 'In review',
      });
    });

    return res.json(await getHazardDetail(hazardId));
  } catch (err) {
    return next(err);
  }
});

router.post('/hazards/:id/close', requireAuth, requireRole(...REVIEWER_ROLES), async (req, res, next) => {
  try {
    const hazardId = parseId(req.params.id, 'hazard id');
    const password = req.body?.password;
    const comment = optionalText(req.body?.comment);

    const preDetail = await getHazardDetail(hazardId);
    if (!preDetail) throw httpError(404, 'Hazard not found');
    if (preDetail.status === 'Closed') {
      throw httpError(409, 'Hazard is already Closed');
    }
    if (!preDetail.closure_eligibility.can_close) {
      throw httpError(409, preDetail.closure_eligibility.reasons.join('; '));
    }

    await requireValidESignature(req.user.id, password);

    await db.transaction(async (client) => {
      const { rows: hRows } = await client.query('SELECT * FROM hazards WHERE id = $1 FOR UPDATE', [hazardId]);
      const haz = hRows[0];
      if (!haz) throw httpError(404, 'Hazard not found');
      if (haz.status === 'Closed') throw httpError(409, 'Hazard is already Closed');

      const { rows: controls } = await client.query('SELECT * FROM risk_controls WHERE hazard_id = $1', [hazardId]);
      const check = evaluateHazardClosure(haz, controls);
      if (!check.can_close) {
        throw httpError(409, check.reasons.join('; '));
      }

      await client.query(
        `UPDATE hazards
         SET status = 'Closed',
             closed_by = $1,
             closed_at = now(),
             updated_at = now()
         WHERE id = $2`,
        [req.user.id, hazardId]
      );

      await recordAudit(client, {
        entityType: 'hazard',
        entityId: hazardId,
        action: 'CLOSED',
        actorId: req.user.id,
        fromStatus: haz.status,
        toStatus: 'Closed',
        eSigned: true,
        comment: comment || 'Risk control verification and residual risk accepted with e-signature',
      });
    });

    return res.json(await getHazardDetail(hazardId));
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
