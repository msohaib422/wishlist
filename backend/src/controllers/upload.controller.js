const { uploadBuffer } = require('../config/cloudinary');
const { ok, created } = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');

/** Generic authenticated image upload; the returned identifiers are stored by callers. */
const uploadImage = asyncHandler(async (req, res) => {
  if (!req.file) throw ApiError.badRequest('Please choose an image to upload');
  const result = await uploadBuffer(req.file.buffer, {
    folder: req.body.folder || 'general',
    resourceType: 'image',
    originalName: req.file.originalname,
  });
  return created(res, { url: result.secure_url, publicId: result.public_id }, 'Image uploaded');
});

const health = asyncHandler(async (_req, res) => ok(res, { status: 'ok' }));

module.exports = { uploadImage, health };
