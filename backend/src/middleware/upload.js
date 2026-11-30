const multer = require('multer');
const config = require('../config/env');

const IMAGE_MIME = /^image\/(jpeg|png|webp|jpg)$/;
const DOC_MIME = /^image\/(jpeg|png|jpg)$|^application\/pdf$/;

function makeUpload(rule, field = 'file', maxFiles = 1) {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: config.maxFileSizeMb * 1024 * 1024, files: maxFiles },
    fileFilter: (_req, file, cb) => {
      if (!rule.mime.test(file.mimetype)) {
        return cb(new Error('Unsupported file type. Allowed: ' + rule.label));
      }
      cb(null, true);
    },
  })[maxFiles > 1 ? 'array' : 'single'](field, maxFiles > 1 ? maxFiles : undefined);
}

const IMAGE_RULE = { mime: IMAGE_MIME, label: 'JPEG, PNG, WebP' };
const DOC_RULE = { mime: DOC_MIME, label: 'JPEG, PNG, PDF' };

const uploadImage = makeUpload(IMAGE_RULE);
const uploadDocument = makeUpload(DOC_RULE);
const uploadDocuments = makeUpload(DOC_RULE, 'files', 10);

module.exports = { uploadImage, uploadDocument, uploadDocuments };
