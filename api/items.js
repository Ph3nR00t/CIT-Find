const { getPool } = require('./_lib/db');
const { getSessionUser, sendJson } = require('./_lib/auth');
const { parseRequestPayload, uploadToCloudinary, uploadDataUrlToCloudinary, isCloudinaryConfigured } = require('./_lib/upload');

async function handler(req, res) {
  try {
    const sessionUser = getSessionUser(req);
    const pool = getPool();

    if (req.method === 'GET') {
      if (!sessionUser) {
        return sendJson(res, 401, { success: false, message: 'Unauthorized' });
      }
      const [rows] = await pool.execute(
        `SELECT i.*, u.email AS reporter_email
         FROM items i
         LEFT JOIN users u ON i.user_id = u.user_id
         WHERE i.status = 'available'
         ORDER BY i.created_at DESC`
      );
      return sendJson(res, 200, rows);
    }

    if (req.method === 'POST') {
      if (!sessionUser) {
        return sendJson(res, 401, { success: false, message: 'Please log in to report an item' });
      }

      const { fields, files } = await parseRequestPayload(req);
      const item_name = String(fields.item_name || '').trim();
      const description = String(fields.description || '').trim();
      const location = String(fields.location || '').trim();
      const category = String(fields.category || 'Other').trim();
      const item_type = fields.item_type === 'lost' ? 'lost' : 'found';
      const email = String(fields.email || sessionUser.email || '').trim();

      if (!item_name || !description || !location || !email) {
        return sendJson(res, 400, { success: false, message: 'Please fill in all required fields' });
      }

      let image_path = null;
      if (fields.image_data || files.item_image) {
        if (!isCloudinaryConfigured()) {
          return sendJson(res, 400, {
            success: false,
            message: 'Image upload requires Cloudinary environment variables to be configured on Vercel.',
          });
        }
        image_path = fields.image_data
          ? await uploadDataUrlToCloudinary(fields.image_data, 'items')
          : await uploadToCloudinary(files.item_image.buffer, 'items');
      }

      const [result] = await pool.execute(
        `INSERT INTO items (user_id, item_name, description, location, category, item_type, image_path, contact_email, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'available')`,
        [sessionUser.user_id, item_name, description, location, category, item_type, image_path, email]
      );

      return sendJson(res, 201, {
        success: true,
        message: 'Item reported successfully!',
        item_id: result.insertId,
      });
    }

    return sendJson(res, 405, { success: false, message: 'Method not allowed' });
  } catch (err) {
    console.error('Items API error:', err);
    return sendJson(res, 500, { success: false, message: err.message || 'Server error' });
  }
}

module.exports = handler;
