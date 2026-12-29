const multer = require('multer');
const config = require('../config');
const { getUniqueDiskFileName } = require('../utils/fileStorage');

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, config.FILES_DIR);
  },
  filename: (req, file, cb) => {
    let originalName = file.originalname || 'file';
    try {
      const decoded = Buffer.from(originalName, 'latin1').toString('utf8');
      if (decoded && !decoded.includes('\uFFFD')) {
        originalName = decoded;
      }
    } catch (_) {}
    cb(null, getUniqueDiskFileName(config.FILES_DIR, originalName));
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: config.MAX_FILE_SIZE_BYTES,
  },
});

module.exports = upload;
