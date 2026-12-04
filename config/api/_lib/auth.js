require('./env');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { getPool } = require('./db');

const COOKIE_NAME = 'cit_find_token';
const TOKEN_MAX_AGE = 60 * 60 * 24; // 24 hours

function getJwtSecret() {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET environment variable is not configured');
  }
  return process.env.JWT_SECRET;
}

function parseCookies(req) {
  const header = (req.headers && req.headers.cookie) || '';
  const cookies = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (!key) continue;
    let val = part.slice(idx + 1).trim();
    try {
      val = decodeURIComponent(val);
    } catch {
      // A malformed cookie must not crash the request; keep the raw value.
    }
    cookies[key] = val;
  }
  return cookies;
}

function getSessionUser(req) {
  const cookies = parseCookies(req);
  const token = cookies[COOKIE_NAME];
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
    return decoded && typeof decoded === 'object' ? decoded : null;
  } catch {
    return null;
  }
}

// Verify the signed token AND confirm the account still exists, is verified,
// and has the current role in the database. This prevents a stale or forged
// token from keeping admin rights after a demotion/deletion.
async function getVerifiedUser(req) {
  const claims = getSessionUser(req);
  if (!claims || !claims.user_id) return null;
  const [rows] = await getPool().execute(
    'SELECT user_id, fullname, email, user_type, is_verified FROM users WHERE user_id = ? LIMIT 1',
    [claims.user_id]
  );
  const user = rows[0];
  if (!user || !user.is_verified) return null;
  return user;
}

function isBcryptHash(hash) {
  return typeof hash === 'string' && /^\$2[aby]\$/.test(hash);
}

function hashPassword(plain) {
  return bcrypt.hash(String(plain), 10);
}

async function verifyPassword(plain, storedHash) {
  if (!storedHash) return false;
  if (isBcryptHash(storedHash)) {
    return bcrypt.compare(String(plain), storedHash);
  }
  // Legacy unsalted MD5 hashes are compared in constant time and upgraded to
  // bcrypt after a successful login.
  const md5 = crypto.createHash('md5').update(String(plain)).digest('hex');
  const a = Buffer.from(md5, 'utf8');
  const b = Buffer.from(String(storedHash), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function setSessionCookie(res, user) {
  const payload = {
    user_id: user.user_id,
    fullname: user.fullname,
    email: user.email,
    user_type: user.user_type,
  };
  const token = jwt.sign(payload, getJwtSecret(), {
    algorithm: 'HS256',
    expiresIn: TOKEN_MAX_AGE,
  });
  const isProd = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${TOKEN_MAX_AGE}`,
  ];
  if (isProd) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
  return payload;
}

function clearSessionCookie(res) {
  const isProd = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
  const parts = [
    `${COOKIE_NAME}=`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isProd) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function sendJson(res, statusCode, data) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(data));
}

module.exports = {
  COOKIE_NAME,
  TOKEN_MAX_AGE,
  getSessionUser,
  getVerifiedUser,
  setSessionCookie,
  clearSessionCookie,
  verifyPassword,
  hashPassword,
  isBcryptHash,
  sendJson,
};
