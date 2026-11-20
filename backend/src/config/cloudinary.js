const cloudinary = require('cloudinary').v2;
const config = require('./env');
const ApiError = require('../utils/ApiError');

const configured = Boolean(
  config.cloudinary.cloudName && config.cloudinary.apiKey && config.cloudinary.apiSecret
);

if (configured) {
  cloudinary.config({
    cloud_name: config.cloudinary.cloudName,
    api_key: config.cloudinary.apiKey,
    api_secret: config.cloudinary.apiSecret,
    secure: true,
  });
}

/**
 * Upload a memory-buffer file to Cloudinary.
 * @param {Buffer} buffer
 * @param {{folder?: string, resourceType?: 'image'|'raw'|'auto', originalName?: string}} opts
 */
async function uploadBuffer(buffer, opts = {}) {
  // Never call an external service during automated tests.
  if (config.isTest) {
    return {
      secure_url: `https://test.local/${opts.folder || 'misc'}/upload.png`,
      public_id: `test_${Date.now()}`,
      resource_type: opts.resourceType || 'image',
    };
  }
  if (!configured) {
    throw new ApiError(503, 'File uploads are not configured. Set CLOUDINARY_* environment variables.');
  }
  const folder = `${config.cloudinary.folder}/${opts.folder || 'misc'}`;
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: opts.resourceType || 'image',
        public_id: opts.originalName ? String(opts.originalName).replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) : undefined,
      },
      (error, result) => (error ? reject(error) : resolve(result))
    );
    stream.end(buffer);
  });
}

async function destroyFile(publicId, resourceType = 'image') {
  if (!configured || !publicId) return;
  try {
    await cloudinary.uploader.destroy(publicId, { resource_type: resourceType });
  } catch (err) {
    // Non-fatal: log and continue; the file is orphaned but the DB operation proceeds.
    // eslint-disable-next-line no-console
    console.error('Cloudinary destroy failed:', err.message);
  }
}

module.exports = { configured, uploadBuffer, destroyFile };
