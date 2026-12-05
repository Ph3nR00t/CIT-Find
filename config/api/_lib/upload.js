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

function detectFormat(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return 'png';
  }
  if (buffer.subarray(0, 4).toString('ascii') === 'GIF8') return 'gif';
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

function sniffImage(buffer) {
  return Boolean(detectFormat(buffer));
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

function dataUrlToBuffer(dataUrl) {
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
  return buffer;
}

function uploadBufferToCloudinary(buffer, folder) {
  if (!Buffer.isBuffer(buffer) || !buffer.length || !sniffImage(buffer)) {
    return Promise.reject(badRequest('Invalid image file'));
  }
  if (!isCloudinaryConfigured()) {
    return Promise.reject(badRequest('Image upload is not configured'));
  }

  configureCloudinary();
  const format = detectFormat(buffer);

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: `cit-find/${folder}`,
        resource_type: 'image',
        allowed_formats: ALLOWED_FORMATS,
        unique_filename: true,
        overwrite: false,
        timeout: 20000,
        ...(format ? { format } : {}),
      },
      (error, result) => {
        if (error) return reject(error);
        if (!result || !result.secure_url) {
          return reject(new Error('Cloudinary upload failed'));
        }
        resolve({ secure_url: result.secure_url, public_id: result.public_id });
      }
    );
    stream.end(buffer);
  });
}

async function uploadDataUrlToCloudinary(dataUrl, folder) {
  if (!dataUrl || !isCloudinaryConfigured()) {
    return null;
  }
  const buffer = dataUrlToBuffer(dataUrl);
  const result = await uploadBufferToCloudinary(buffer, folder);
  return result.secure_url;
}

module.exports = {
  isCloudinaryConfigured,
  dataUrlToBuffer,
  uploadBufferToCloudinary,
  uploadDataUrlToCloudinary,
};
