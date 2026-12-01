const multer = require('multer');
const config = require('../config/env');

const IMAGE_MIME = /^image\/(jpeg|png|webp|jpg)$/;
const DOC_MIME = /^image\/(jpeg|png|jpg)$|^application\/pdf$/;

function makeUpload(rule) {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: config.maxFileSizeMb * 1024 * 1024, files: 1 },
    fileFilter: (_req, file, cb) => {
      if (!rule.mime.test(file.mimetype)) {
        return cb(new Error('Unsupported file type. Allowed: ' + rule.label));
      }
      cb(null, true);
    },
  }).single('file');
}

const IMAGE_RULE = { mime: IMAGE_MIME, label: 'JPEG, PNG, WebP' };
const DOC_RULE = { mime: DOC_MIME, label: 'JPEG, PNG, PDF' };

const uploadImage = makeUpload(IMAGE_RULE);
const uploadDocument = makeUpload(DOC_RULE);

module.exports = { uploadImage, uploadDocument };
