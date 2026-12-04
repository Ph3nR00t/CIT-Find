require('./env');
const Busboy = require('busboy');
const { v2: cloudinary } = require('cloudinary');

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_DATA_URL_BYTES = 6 * 1024 * 1024;
const MAX_JSON_BYTES = 6 * 1024 * 1024;

const ALLOWED_IMAGE_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);
const ALLOWED_FORMATS = ['jpg', 'jpeg', 'png', 'webp', 'gif'];
const DATA_URL_RE = /^data:image\/(?:jpe?g|png|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;

function badRequest(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

// Verify the file signature rather than trusting the client-supplied MIME type.
function sniffImage(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return false;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return true; // JPEG
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return true; // PNG
  }
  if (buffer.subarray(0, 4).toString('ascii') === 'GIF8') return true; // GIF
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return true; // WEBP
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

function parseMultipart(req) {
  return new Promise((resolve, reject) => {
    const contentType = req.headers['content-type'] || '';
    if (!contentType.includes('multipart/form-data')) {
      reject(new Error('Expected multipart/form-data'));
      return;
    }

    const busboy = Busboy({
      headers: req.headers,
      limits: { fileSize: MAX_FILE_BYTES, files: 1 },
    });

    const fields = {};
    const files = {};

    busboy.on('field', (name, val) => {
      fields[name] = val;
    });

    busboy.on('file', (name, stream, info) => {
      const mime = String(info.mimeType || '').toLowerCase();
      if (!ALLOWED_IMAGE_MIME.has(mime)) {
        stream.resume();
        reject(badRequest('Unsupported image type'));
        return;
      }

      const chunks = [];
      let truncated = false;

      stream.on('limit', () => {
        truncated = true;
      });
      stream.on('data', (chunk) => chunks.push(chunk));
      stream.on('end', () => {
        if (truncated) {
          reject(badRequest('File exceeds 5MB limit', 413));
          return;
        }
        const buffer = Buffer.concat(chunks);
        if (buffer.length === 0) return;
        if (!sniffImage(buffer)) {
          reject(badRequest('Invalid image file'));
          return;
        }
        files[name] = {
          buffer,
          filename: info.filename,
          mimeType: mime,
        };
      });
    });

    busboy.on('error', reject);
    busboy.on('finish', () => resolve({ fields, files }));

    if (Buffer.isBuffer(req.rawBody)) {
      busboy.end(req.rawBody);
    } else if (Buffer.isBuffer(req.body)) {
      busboy.end(req.body);
    } else if (typeof req.body === 'string' && req.body.length > 0) {
      busboy.end(Buffer.from(req.body));
    } else if (req.readableEnded) {
      reject(new Error(`Request stream already ended before parsing multipart (body type: ${typeof req.body})`));
    } else {
      req.pipe(busboy);
    }
  });
}

function configureCloudinary() {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
}

function uploadToCloudinary(buffer, folder) {
  if (!isCloudinaryConfigured()) {
    return Promise.resolve(null);
  }

  if (!sniffImage(buffer)) {
    return Promise.reject(badRequest('Invalid image file'));
  }

  configureCloudinary();

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: `cit-find/${folder}`,
        resource_type: 'image',
        allowed_formats: ALLOWED_FORMATS,
      },
      (error, result) => {
        if (error) return reject(error);
        resolve(result.secure_url);
      }
    );
    stream.end(buffer);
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

async function parseRequestPayload(req) {
  const contentType = req.headers['content-type'] || '';
  const isJson = contentType.includes('application/json');

  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return { fields: req.body, files: {} };
  }

  if (isJson) {
    if (typeof req.body === 'string') {
      if (Buffer.byteLength(req.body) > MAX_JSON_BYTES) {
        throw badRequest('Request body too large', 413);
      }
      return { fields: req.body ? JSON.parse(req.body) : {}, files: {} };
    }
    if (Buffer.isBuffer(req.body)) {
      if (req.body.length > MAX_JSON_BYTES) {
        throw badRequest('Request body too large', 413);
      }
      return {
        fields: req.body.length ? JSON.parse(req.body.toString('utf8')) : {},
        files: {},
      };
    }

    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_JSON_BYTES) {
        throw badRequest('Request body too large', 413);
      }
      chunks.push(chunk);
    }
    const raw = Buffer.concat(chunks).toString('utf8');
    return { fields: raw ? JSON.parse(raw) : {}, files: {} };
  }

  return parseMultipart(req);
}

module.exports = {
  isCloudinaryConfigured,
  parseMultipart,
  parseRequestPayload,
  uploadToCloudinary,
  uploadDataUrlToCloudinary,
};
