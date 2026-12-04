require('./env');
const { v2: cloudinary } = require('cloudinary');

const MAX_DATA_URL_BYTES = 6 * 1024 * 1024;

const ALLOWED_FORMATS = ['jpg', 'jpeg', 'png', 'webp', 'gif'];
const DATA_URL_RE = /^data:image\/(?:jpe?g|png|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;

function badRequest(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function sniffImage(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return false;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return true;
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return true;
  }
  if (buffer.subarray(0, 4).toString('ascii') === 'GIF8') return true;
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return true;
  }
  return false;
}

function isCloudinaryConfigured() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
  );
}

function configureCloudinary() {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
}

async function uploadDataUrlToCloudinary(dataUrl, folder) {
  if (!dataUrl || !isCloudinaryConfigured()) {
    return null;
  }
  if (typeof dataUrl !== 'string') {
    throw badRequest('Invalid image format');
  }
  const trimmed = dataUrl.trim();
  if (trimmed.length > MAX_DATA_URL_BYTES) {
    throw badRequest('Image is too large', 413);
  }
  if (!DATA_URL_RE.test(trimmed)) {
    throw badRequest('Unsupported image type');
  }

  const comma = trimmed.indexOf(',');
  const buffer = Buffer.from(trimmed.slice(comma + 1), 'base64');
  if (!buffer.length || !sniffImage(buffer)) {
    throw badRequest('Invalid image file');
  }

  configureCloudinary();
  const result = await cloudinary.uploader.upload(trimmed, {
    folder: `cit-find/${folder}`,
    resource_type: 'image',
    allowed_formats: ALLOWED_FORMATS,
  });
  return result.secure_url;
}

module.exports = {
  isCloudinaryConfigured,
  uploadDataUrlToCloudinary,
};
