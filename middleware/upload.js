const multer = require('multer');

// Files are kept in memory and persisted as base64 data URIs on the
// document itself — consistent with the app's original storage approach.
const storage = multer.memoryStorage();

function imageFilter(req, file, cb) {
  if (file.mimetype.startsWith('image/')) {
    cb(null, true);
  } else {
    cb(new Error('Only image files are allowed for the photo upload.'));
  }
}

// Clinical documents: images (photos, X-rays) and PDFs (lab reports,
// prescriptions, medical records).
function documentFilter(req, file, cb) {
  if (file.mimetype.startsWith('image/') || file.mimetype === 'application/pdf') {
    cb(null, true);
  } else {
    cb(new Error('Only image or PDF files are allowed.'));
  }
}

const upload = multer({
  storage,
  fileFilter: imageFilter,
  limits: { fileSize: 3 * 1024 * 1024 }, // 3 MB
});

const uploadDocument = multer({
  storage,
  fileFilter: documentFilter,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
});

module.exports = upload;
module.exports.uploadDocument = uploadDocument;
