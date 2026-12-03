require('./env');
const Busboy = require('busboy');
const { v2: cloudinary } = require('cloudinary');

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
      limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    });

    const fields = {};
    const files = {};

    busboy.on('field', (name, val) => {
      fields[name] = val;
    });

    busboy.on('file', (name, stream, info) => {
      const chunks = [];
      let truncated = false;

      stream.on('limit', () => {
        truncated = true;
      });
      stream.on('data', (chunk) => chunks.push(chunk));
      stream.on('end', () => {
        if (truncated) {
          reject(new Error('File exceeds 5MB limit'));
          return;
        }
        const buffer = Buffer.concat(chunks);
        if (buffer.length > 0) {
          files[name] = {
            buffer,
            filename: info.filename,
            mimeType: info.mimeType,
          };
        }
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

  configureCloudinary();

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: `cit-find/${folder}`, resource_type: 'image' },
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
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    throw new Error('Invalid image format');
  }
  configureCloudinary();
  const result = await cloudinary.uploader.upload(dataUrl, {
    folder: `cit-find/${folder}`,
    resource_type: 'image',
  });
  return result.secure_url;
}

async function parseRequestPayload(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return { fields: req.body, files: {} };
  }
  const contentType = req.headers['content-type'] || '';
  if (contentType.includes('application/json')) {
    if (typeof req.body === 'string') {
      return { fields: JSON.parse(req.body || '{}'), files: {} };
    }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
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
