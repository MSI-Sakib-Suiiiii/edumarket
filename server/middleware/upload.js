const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

const STORAGE = path.join(__dirname, '..', '..', 'storage');

const IMAGE_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

const storage = multer.diskStorage({
  destination(req, file, cb) {
    let dir = 'images';
    if (file.fieldname === 'file') dir = 'notes';
    if (file.fieldname === 'id_card') dir = 'ids';
    const full = path.join(STORAGE, dir);
    fs.mkdirSync(full, { recursive: true });
    cb(null, full);
  },
  filename(req, file, cb) {
    const ext = file.mimetype === 'application/pdf' ? '.pdf' : IMAGE_TYPES[file.mimetype];
    cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`);
  },
});

function fileFilter(req, file, cb) {
  if (file.fieldname === 'file') {
    if (file.mimetype !== 'application/pdf') return cb(new Error('Notes must be a PDF file.'));
    return cb(null, true);
  }
  if (!IMAGE_TYPES[file.mimetype]) return cb(new Error('Images must be JPG, PNG or WEBP.'));
  cb(null, true);
}

const upload = multer({ storage, fileFilter, limits: { fileSize: 15 * 1024 * 1024 } });

// Path stored in the DB, relative to /storage
const rel = (file) => path.relative(STORAGE, file.path).split(path.sep).join('/');
const abs = (relPath) => {
  const full = path.resolve(STORAGE, relPath);
  if (!full.startsWith(STORAGE + path.sep)) throw new Error('Bad path');
  return full;
};

// Make sure an uploaded "PDF" really starts with %PDF
function isRealPdf(fullPath) {
  const fd = fs.openSync(fullPath, 'r');
  const buf = Buffer.alloc(5);
  fs.readSync(fd, buf, 0, 5, 0);
  fs.closeSync(fd);
  return buf.toString() === '%PDF-';
}

function removeFile(relPath) {
  if (!relPath || relPath.startsWith('seed/')) return;
  fs.rm(abs(relPath), { force: true }, () => {});
}

module.exports = { upload, rel, abs, isRealPdf, removeFile, STORAGE };
