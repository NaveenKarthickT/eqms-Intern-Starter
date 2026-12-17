const { verifyPassword } = require('../auth');

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  err.expose = true;
  return err;
}

function parseId(raw, label = 'id') {
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) {
    throw httpError(400, `Invalid ${label}`);
  }
  return num;
}

function requireText(value, fieldName) {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed) {
    throw httpError(400, `${fieldName} is required`);
  }
  return trimmed;
}

function optionalText(value) {
  if (value === undefined || value === null) return null;
  const trimmed = String(value).trim();
  return trimmed || null;
}

function parseListQuery(query, sortColumns, defaultSortKey, defaultOrder = 'ASC') {
  const sortKey = query.sort ? String(query.sort) : defaultSortKey;
  if (!Object.prototype.hasOwnProperty.call(sortColumns, sortKey)) {
    throw httpError(400, `Invalid sort field. Allowed: ${Object.keys(sortColumns).join(', ')}`);
  }

  let order = defaultOrder;
  if (query.order !== undefined && query.order !== '') {
    const upper = String(query.order).toUpperCase();
    if (upper !== 'ASC' && upper !== 'DESC') {
      throw httpError(400, 'order must be asc or desc');
    }
    order = upper;
  }

  let limit = null;
  if (query.limit !== undefined && query.limit !== '') {
    const parsedLimit = Number(query.limit);
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 100) {
      throw httpError(400, 'limit must be an integer between 1 and 100');
    }
    limit = parsedLimit;
  }

  let offset = 0;
  if (query.offset !== undefined && query.offset !== '') {
    const parsedOffset = Number(query.offset);
    if (!Number.isInteger(parsedOffset) || parsedOffset < 0) {
      throw httpError(400, 'offset must be a non-negative integer');
    }
    offset = parsedOffset;
  }

  const search = optionalText(query.search);

  return {
    orderBySql: `${sortColumns[sortKey]} ${order}`,
    limit,
    offset,
    search,
  };
}

async function requireValidESignature(userId, password) {
  if (!password || typeof password !== 'string') {
    throw httpError(400, 'Password is required for electronic signature');
  }
  const ok = await verifyPassword(userId, password);
  if (!ok) {
    throw httpError(401, 'Electronic signature verification failed: invalid password');
  }
}

async function recordAudit(
  client,
  { entityType, entityId, action, actorId, fromStatus = null, toStatus = null, eSigned = false, comment = null }
) {
  await client.query(
    `INSERT INTO audit_logs (entity_type, entity_id, action, actor_id, from_status, to_status, e_signed, comment)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [entityType, entityId, action, actorId, fromStatus, toStatus, Boolean(eSigned), comment]
  );
}

module.exports = {
  httpError,
  parseId,
  requireText,
  optionalText,
  parseListQuery,
  requireValidESignature,
  recordAudit,
};
