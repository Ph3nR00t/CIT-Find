const { getPool } = require('./_lib/db');
const { getSessionUser, sendJson } = require('./_lib/auth');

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
    const sessionUser = getSessionUser(req);
    if (!sessionUser || sessionUser.user_type !== 'admin') {
      return sendJson(res, 403, { success: false, message: 'Admin access required' });
    }

    const pool = getPool();

    if (req.method === 'GET') {
      const url = new URL(req.url, 'http://localhost');
      const resource = url.searchParams.get('resource') || 'stats';

      if (resource === 'stats') {
        const [[{ total_items }]] = await pool.execute('SELECT COUNT(*) AS total_items FROM items');
        const [[{ lost_items }]] = await pool.execute("SELECT COUNT(*) AS lost_items FROM items WHERE item_type = 'lost'");
        const [[{ found_items }]] = await pool.execute("SELECT COUNT(*) AS found_items FROM items WHERE item_type = 'found'");
        const [[{ pending_claims }]] = await pool.execute("SELECT COUNT(*) AS pending_claims FROM claims WHERE status = 'pending'");
        const [[{ approved_claims }]] = await pool.execute("SELECT COUNT(*) AS approved_claims FROM claims WHERE status = 'approved'");
        const [[{ total_users }]] = await pool.execute('SELECT COUNT(*) AS total_users FROM users');

        return sendJson(res, 200, {
          total_items,
          lost_items,
          found_items,
          pending_claims,
          approved_claims,
          total_users,
        });
      }

      if (resource === 'items') {
        const [rows] = await pool.execute(
          `SELECT i.*, u.email
           FROM items i
           LEFT JOIN users u ON i.user_id = u.user_id
           ORDER BY i.created_at DESC`
        );
        return sendJson(res, 200, rows);
      }

      if (resource === 'claims') {
        const [rows] = await pool.execute(
          `SELECT c.*, i.item_name, i.item_type
           FROM claims c
           JOIN items i ON c.item_id = i.item_id
           ORDER BY c.claim_date DESC`
        );
        return sendJson(res, 200, rows);
      }

      if (resource === 'users') {
        const [rows] = await pool.execute(
          'SELECT user_id, fullname, email, contact_number, user_type, is_verified, last_login, created_at FROM users ORDER BY created_at DESC'
        );
        return sendJson(res, 200, rows);
      }

      return sendJson(res, 400, { success: false, message: 'Unknown resource' });
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const action = body.action;

      if (action === 'update_item_status') {
        const item_id = Number(body.item_id || 0);
        const status = body.status === 'claimed' ? 'claimed' : 'available';
        await pool.execute('UPDATE items SET status = ? WHERE item_id = ?', [status, item_id]);
        return sendJson(res, 200, { success: true });
      }

      if (action === 'delete_item') {
        const item_id = Number(body.item_id || 0);
        await pool.execute('DELETE FROM items WHERE item_id = ?', [item_id]);
        return sendJson(res, 200, { success: true });
      }

      if (action === 'review_claim') {
        const claim_id = Number(body.claim_id || 0);
        const status = body.status === 'approved' ? 'approved' : 'rejected';
        const admin_notes = String(body.admin_notes || '');
        await pool.execute(
          'UPDATE claims SET status = ?, admin_notes = ?, reviewed_by = ?, reviewed_at = NOW() WHERE claim_id = ?',
          [status, admin_notes, sessionUser.user_id, claim_id]
        );
        if (status === 'approved') {
          const [claims] = await pool.execute('SELECT item_id FROM claims WHERE claim_id = ? LIMIT 1', [claim_id]);
          if (claims[0]) {
            await pool.execute("UPDATE items SET status = 'claimed' WHERE item_id = ?", [claims[0].item_id]);
          }
        }
        return sendJson(res, 200, { success: true });
      }

      if (action === 'delete_claim') {
        const claim_id = Number(body.claim_id || 0);
        await pool.execute('DELETE FROM claims WHERE claim_id = ?', [claim_id]);
        return sendJson(res, 200, { success: true });
      }

      if (action === 'set_user_role') {
        const user_id = Number(body.user_id || 0);
        const user_type = body.user_type === 'admin' ? 'admin' : 'user';
        if (user_id === sessionUser.user_id) {
          return sendJson(res, 400, { success: false, message: 'Cannot change your own role' });
        }
        await pool.execute('UPDATE users SET user_type = ? WHERE user_id = ?', [user_type, user_id]);
        return sendJson(res, 200, { success: true });
      }

      if (action === 'delete_user') {
        const user_id = Number(body.user_id || 0);
        if (user_id === sessionUser.user_id) {
          return sendJson(res, 400, { success: false, message: 'Cannot delete your own account' });
        }
        await pool.execute('DELETE FROM users WHERE user_id = ?', [user_id]);
        return sendJson(res, 200, { success: true });
      }

      return sendJson(res, 400, { success: false, message: 'Invalid action' });
    }

    return sendJson(res, 405, { success: false, message: 'Method not allowed' });
  } catch (err) {
    console.error('Admin API error:', err);
    return sendJson(res, 500, { success: false, message: 'Server error' });
  }
};
