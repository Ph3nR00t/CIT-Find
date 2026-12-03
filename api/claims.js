const { getPool } = require('./_lib/db');
const { getSessionUser, sendJson } = require('./_lib/auth');
const { parseRequestPayload, uploadToCloudinary, uploadDataUrlToCloudinary, isCloudinaryConfigured } = require('./_lib/upload');

async function handler(req, res) {
  try {
    if (req.method !== 'POST') {
      return sendJson(res, 405, { success: false, message: 'Method not allowed' });
    }

    const sessionUser = getSessionUser(req);
    if (!sessionUser) {
      return sendJson(res, 401, { success: false, message: 'Please log in to submit a claim' });
    }

    const { fields, files } = await parseRequestPayload(req);
    const item_id = Number(fields.item_id || 0);
    const notes = String(fields.notes || '').trim();
    const contact = String(fields.contact || '').trim();
    const claimant_name = String(fields.claimant_name || sessionUser.fullname || '').trim();
    const claimant_email = String(fields.claimant_email || sessionUser.email || '').trim();

    if (!item_id || !contact || !claimant_name || !claimant_email) {
      return sendJson(res, 400, { success: false, message: 'Missing required claim fields' });
    }

    let proof_image = null;
    if (fields.proof_image_data || files.proof_image) {
      if (!isCloudinaryConfigured()) {
        return sendJson(res, 400, {
          success: false,
          message: 'Proof upload requires Cloudinary environment variables to be configured on Vercel.',
        });
      }
      proof_image = fields.proof_image_data
        ? await uploadDataUrlToCloudinary(fields.proof_image_data, 'proofs')
        : await uploadToCloudinary(files.proof_image.buffer, 'proofs');
    }

    const pool = getPool();
    await pool.execute(
      `INSERT INTO claims (item_id, claimant_id, claimant_name, claimant_email, claimant_contact, proof_image, notes, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`,
      [item_id, sessionUser.user_id, claimant_name, claimant_email, contact, proof_image, notes]
    );

    return sendJson(res, 201, { success: true, message: 'Claim submitted! Waiting for admin approval.' });
  } catch (err) {
    console.error('Claims API error:', err);
    return sendJson(res, 500, { success: false, message: err.message || 'Server error' });
  }
}

module.exports = handler;
