const { getPool } = require('./_lib/db');
const { getVerifiedUser, sendJson } = require('./_lib/auth');
const {
  dataUrlToBuffer,
  uploadBufferToCloudinary,
  isCloudinaryConfigured,
} = require('./_lib/upload');
const { getClientIp, rateLimit, readJsonBody } = require('./_lib/security');

const MAX = {
  item_name: 200,
  description: 5000,
  location: 200,
  email: 150,
};
const CATEGORIES = new Set([
  'Electronics',
  'Books',
  'Keys',
  'Clothing',
  'Bags',
  'ID/Cards',
  'Other',
]);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const REPORT_LIMIT = 15;
const REPORT_WINDOW_MS = 10 * 60 * 1000;
const MAX_BODY_BYTES = 6 * 1024 * 1024;

async function handler(req, res) {
  try {
    const pool = getPool();

    if (req.method === 'GET') {
      const [rows] = await pool.execute(
        `SELECT item_id, item_name, description, location, category, item_type,
                image_path, contact_email, created_at
         FROM items
         WHERE status = 'available'
         ORDER BY created_at DESC`
      );
      return sendJson(res, 200, rows, {
        // Serve the public list from the edge briefly, then revalidate in the
        // background. The uploader still sees their own item immediately.
        cacheControl: 'public, max-age=0, s-maxage=30, stale-while-revalidate=300',
      });
    }

    if (req.method === 'POST') {
      const ip = getClientIp(req);
      const limit = rateLimit(`items:${ip}`, REPORT_LIMIT, REPORT_WINDOW_MS);
      if (!limit.allowed) {
        res.setHeader('Retry-After', String(limit.retryAfter));
        return sendJson(res, 429, {
          success: false,
          message: 'Too many reports. Please try again later.',
        });
      }

      const contentLength = Number(req.headers['content-length'] || 0);
      if (contentLength > MAX_BODY_BYTES) {
        return sendJson(res, 413, { success: false, message: 'Request body too large' });
      }

      const [fields, sessionUser] = await Promise.all([
        readJsonBody(req, MAX_BODY_BYTES),
        getVerifiedUser(req),
      ]);
      const item_name = String(fields.item_name || '').trim();
      const description = String(fields.description || '').trim();
      const location = String(fields.location || '').trim();
      const categoryRaw = String(fields.category || 'Other').trim();
      const category = CATEGORIES.has(categoryRaw) ? categoryRaw : 'Other';
      const item_type = fields.item_type === 'lost' ? 'lost' : 'found';

      const email = String(fields.email || (sessionUser && sessionUser.email) || '')
        .trim()
        .toLowerCase();

      if (!item_name || !description || !location || !email) {
        return sendJson(res, 400, {
          success: false,
          message: 'Please fill in all required fields',
        });
      }

      if (
        item_name.length > MAX.item_name ||
        description.length > MAX.description ||
        location.length > MAX.location ||
        email.length > MAX.email
      ) {
        return sendJson(res, 400, {
          success: false,
          message: 'One or more fields are too long',
        });
      }

      if (!EMAIL_RE.test(email)) {
        return sendJson(res, 400, {
          success: false,
          message: 'Please enter a valid email address',
        });
      }

      let image_path = null;
      if (fields.image_data) {
        if (!isCloudinaryConfigured()) {
          return sendJson(res, 400, {
            success: false,
            message:
              'Image upload requires Cloudinary environment variables to be configured on Vercel.',
          });
        }
        const buffer = dataUrlToBuffer(fields.image_data);
        const uploaded = await uploadBufferToCloudinary(buffer, 'items');
        image_path = uploaded.secure_url;
      }

      const [result] = await pool.execute(
        `INSERT INTO items (user_id, item_name, description, location, category, item_type, image_path, contact_email, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'available')`,
        [
          sessionUser ? sessionUser.user_id : null,
          item_name,
          description,
          location,
          category,
          item_type,
          image_path,
          email,
        ]
      );

      return sendJson(res, 201, {
        success: true,
        message: 'Item reported successfully!',
        item_id: result.insertId,
        image_path,
        category,
        item_type,
      });
    }

    return sendJson(res, 405, { success: false, message: 'Method not allowed' });
  } catch (err) {
    if (err && (err.statusCode === 400 || err.statusCode === 413)) {
      return sendJson(res, err.statusCode, { success: false, message: err.message });
    }
    if (err instanceof SyntaxError) {
      return sendJson(res, 400, { success: false, message: 'Invalid JSON body' });
    }
    console.error('Items API error:', err);
    return sendJson(res, 500, { success: false, message: 'Unable to submit report' });
  }
}

module.exports = handler;
