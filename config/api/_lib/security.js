const DEFAULT_MAX_BYTES = 6 * 1024 * 1024;

function getClientIp(req) {
  const headers = (req && req.headers) || {};
  const realIp = headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) return realIp.trim();
  const forwarded = headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    const parts = forwarded.split(',');
    return parts[parts.length - 1].trim() || 'unknown';
  }
  return (req && req.socket && req.socket.remoteAddress) || 'unknown';
}

function isSameOrigin(req) {
  const origin = req.headers && req.headers.origin;
  if (!origin) return true;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

const buckets = new Map();

function rateLimit(key, max, windowMs) {
  const now = Date.now();
  let entry = buckets.get(key);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + windowMs };
    buckets.set(key, entry);
  }
  entry.count += 1;

  if (buckets.size > 5000) {
    for (const [k, value] of buckets) {
      if (value.resetAt <= now) buckets.delete(k);
    }
  }

  return {
    allowed: entry.count <= max,
    remaining: Math.max(0, max - entry.count),
    retryAfter: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
  };
}

function resetRateLimit(key) {
  buckets.delete(key);
}

function tooLarge() {
  const err = new Error('Request body too large');
  err.statusCode = 413;
  return err;
}

function readJsonBody(req, maxBytes = DEFAULT_MAX_BYTES) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    if (Buffer.byteLength(JSON.stringify(req.body)) > maxBytes) {
      return Promise.reject(tooLarge());
    }
    return Promise.resolve(req.body);
  }

  if (typeof req.body === 'string') {
    if (Buffer.byteLength(req.body) > maxBytes) return Promise.reject(tooLarge());
    try {
      return Promise.resolve(req.body ? JSON.parse(req.body) : {});
    } catch (err) {
      return Promise.reject(err);
    }
  }

  if (Buffer.isBuffer(req.body)) {
    if (req.body.length > maxBytes) return Promise.reject(tooLarge());
    try {
      return Promise.resolve(req.body.length ? JSON.parse(req.body.toString('utf8')) : {});
    } catch (err) {
      return Promise.reject(err);
    }
  }

  return new Promise((resolve, reject) => {
    let raw = '';
    let size = 0;
    let settled = false;

    req.on('data', (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > maxBytes) {
        settled = true;
        reject(tooLarge());
        return;
      }
      raw += chunk;
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

module.exports = {
  DEFAULT_MAX_BYTES,
  getClientIp,
  isSameOrigin,
  rateLimit,
  resetRateLimit,
  readJsonBody,
};
