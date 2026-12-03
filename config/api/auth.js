const { getPool } = require('./_lib/db');
const {
  getSessionUser,
  setSessionCookie,
  clearSessionCookie,
  verifyPassword,
  sendJson,
} = require('./_lib/auth');

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

module.exports = async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      const user = getSessionUser(req);
      if (!user) {
        return sendJson(res, 401, { authenticated: false, message: 'Not logged in' });
      }
      return sendJson(res, 200, { authenticated: true, user });
    }

    if (req.method !== 'POST') {
      return sendJson(res, 405, { success: false, message: 'Method not allowed' });
    }

    const body = await readJsonBody(req);
    const action = body.action;

    if (action === 'logout') {
      clearSessionCookie(res);
      return sendJson(res, 200, { success: true });
    }

    const pool = getPool();

    if (action === 'login') {
      const email = String(body.email || '').trim();
      const password = String(body.password || '');
      if (!email || !password) {
        return sendJson(res, 400, { success: false, message: 'Email and password are required' });
      }

      const [rows] = await pool.execute('SELECT * FROM users WHERE email = ? LIMIT 1', [email]);
      const user = rows[0];
      if (!user || !(await verifyPassword(password, user.password))) {
        return sendJson(res, 401, { success: false, message: 'Invalid email or password!' });
      }

      if (user.user_type !== 'admin') {
        return sendJson(res, 403, { success: false, message: 'Only admin accounts can sign in.' });
      }

      await pool.execute('UPDATE users SET last_login = NOW() WHERE user_id = ?', [user.user_id]);
      const sessionUser = setSessionCookie(res, user);
      return sendJson(res, 200, { success: true, user: sessionUser });
    }

    if (action === 'register') {
      return sendJson(res, 403, {
        success: false,
        message: 'Public registration is disabled. You can browse and report items without an account.',
      });
    }

    return sendJson(res, 400, { success: false, message: 'Invalid action' });
  } catch (err) {
    console.error('Auth API error:', err);
    return sendJson(res, 500, { success: false, message: 'Server error' });
  }
};
