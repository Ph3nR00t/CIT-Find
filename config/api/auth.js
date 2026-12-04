const { getPool } = require('./_lib/db');
const {
  getSessionUser,
  getVerifiedUser,
  setSessionCookie,
  clearSessionCookie,
  verifyPassword,
  hashPassword,
  isBcryptHash,
  sendJson,
} = require('./_lib/auth');
const {
  readJsonBody,
  isSameOrigin,
  getClientIp,
  rateLimit,
  resetRateLimit,
} = require('./_lib/security');

const LOGIN_IP_LIMIT = 20;
const LOGIN_EMAIL_LIMIT = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

// A real bcrypt hash used only when the email is unknown, so the response time
// does not reveal whether an account exists.
const DUMMY_PASSWORD_HASH = '$2a$10$lmbHtxqJW/gu4TVf/rjP9uFBW1Okw3l9dFQYhVek/JC6JmFiSan4S';

module.exports = async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      const claims = getSessionUser(req);
      if (!claims) {
        return sendJson(res, 401, { authenticated: false, message: 'Not logged in' });
      }
      const user = await getVerifiedUser(req);
      if (!user) {
        clearSessionCookie(res);
        return sendJson(res, 401, { authenticated: false, message: 'Not logged in' });
      }
      return sendJson(res, 200, { authenticated: true, user });
    }

    if (req.method !== 'POST') {
      return sendJson(res, 405, { success: false, message: 'Method not allowed' });
    }

    // Blocks cross-site form submissions that try to reuse the session cookie.
    if (!isSameOrigin(req)) {
      return sendJson(res, 403, { success: false, message: 'Invalid request origin' });
    }

    const body = await readJsonBody(req);
    const action = body.action;

    if (action === 'logout') {
      clearSessionCookie(res);
      return sendJson(res, 200, { success: true });
    }

    if (action === 'login') {
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');

      const ip = getClientIp(req);
      const ipLimit = rateLimit(`login:ip:${ip}`, LOGIN_IP_LIMIT, LOGIN_WINDOW_MS);
      if (!ipLimit.allowed) {
        res.setHeader('Retry-After', String(ipLimit.retryAfter));
        return sendJson(res, 429, {
          success: false,
          message: 'Too many login attempts. Please try again later.',
        });
      }

      if (email) {
        const emailLimit = rateLimit(`login:email:${email}`, LOGIN_EMAIL_LIMIT, LOGIN_WINDOW_MS);
        if (!emailLimit.allowed) {
          res.setHeader('Retry-After', String(emailLimit.retryAfter));
          return sendJson(res, 429, {
            success: false,
            message: 'Too many login attempts. Please try again later.',
          });
        }
      }

      if (!email || !password || email.length > 150 || password.length > 200) {
        return sendJson(res, 400, {
          success: false,
          message: 'Email and password are required',
        });
      }

      const pool = getPool();
      // LOWER() makes login case-insensitive even when the column collation is
      // case-sensitive (e.g. utf8mb4_bin on some TiDB clusters).
      const [rows] = await pool.execute(
        'SELECT * FROM users WHERE LOWER(email) = ? LIMIT 1',
        [email]
      );
      const user = rows[0];

      // Always run a bcrypt comparison, even for unknown emails, so the
      // response time does not reveal whether the account exists.
      const passwordOk = await verifyPassword(
        password,
        user ? user.password : DUMMY_PASSWORD_HASH
      );
      if (!user || !passwordOk || user.user_type !== 'admin' || !user.is_verified) {
        return sendJson(res, 401, { success: false, message: 'Invalid email or password!' });
      }

      // Upgrade legacy unsalted MD5 hashes to bcrypt on the next login.
      if (!isBcryptHash(user.password)) {
        try {
          const upgraded = await hashPassword(password);
          await pool.execute('UPDATE users SET password = ? WHERE user_id = ?', [
            upgraded,
            user.user_id,
          ]);
        } catch (err) {
          console.error('Password hash upgrade failed:', err);
        }
      }

      await pool.execute('UPDATE users SET last_login = NOW() WHERE user_id = ?', [user.user_id]);
      const sessionUser = setSessionCookie(res, user);
      resetRateLimit(`login:email:${email}`);
      return sendJson(res, 200, { success: true, user: sessionUser });
    }

    if (action === 'register') {
      return sendJson(res, 403, {
        success: false,
        message:
          'Public registration is disabled. You can browse and report items without an account.',
      });
    }

    return sendJson(res, 400, { success: false, message: 'Invalid action' });
  } catch (err) {
    if (err && err.statusCode === 413) {
      return sendJson(res, 413, { success: false, message: 'Request body too large' });
    }
    if (err instanceof SyntaxError) {
      return sendJson(res, 400, { success: false, message: 'Invalid JSON body' });
    }
    console.error('Auth API error:', err);
    return sendJson(res, 500, { success: false, message: 'Server error' });
  }
};
