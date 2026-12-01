const router = require('express').Router();
const ctrl = require('../controllers/upload.controller');
const { protect } = require('../middleware/auth');
const { uploadImage } = require('../middleware/upload');

router.use(protect);
router.post('/image', uploadImage, ctrl.uploadImage);

module.exports = router;
