const crypto = require('crypto');
const multer = require('multer');
const storage = require('../utils/storage');

const IMAGE_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

// A multer storage engine that keeps the bytes in memory (for checks such as
// "is this really a PDF") and saves them through utils/storage (disk or MySQL).
const engine = {
  _handleFile(req, file, cb) {
    const chunks = [];
    file.stream.on('data', (c) => chunks.push(c));
    file.stream.on('error', cb);
    file.stream.on('end', async () => {
      const buffer = Buffer.concat(chunks);
      const dir = file.fieldname === 'file' ? 'notes' : file.fieldname === 'id_card' ? 'ids' : 'images';
      const ext = file.mimetype === 'application/pdf' ? '.pdf' : IMAGE_TYPES[file.mimetype];
      const relPath = `${dir}/${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
      try {
        await storage.save(relPath, buffer);
        cb(null, { relPath, buffer, size: buffer.length });
      } catch (err) { cb(err); }
    });
  },
  _removeFile(req, file, cb) {
    storage.remove(file.relPath).then(() => cb(null), cb);
  },
};

function fileFilter(req, file, cb) {
  if (file.fieldname === 'file') {
    if (file.mimetype !== 'application/pdf') return cb(new Error('Notes must be a PDF file.'));
    return cb(null, true);
  }
  if (!IMAGE_TYPES[file.mimetype]) return cb(new Error('Images must be JPG, PNG or WEBP.'));
  cb(null, true);
}

const upload = multer({ storage: engine, fileFilter, limits: { fileSize: 15 * 1024 * 1024 } });

// Path stored in the DB, e.g. "notes/1790000000000-ab12cd34ef56.pdf"
const rel = (file) => file.relPath;

// Make sure an uploaded "PDF" really starts with %PDF
const isRealPdf = (file) => file.buffer.subarray(0, 5).toString() === '%PDF-';

function removeFile(relPath) {
  storage.remove(relPath).catch(() => {});
}

module.exports = { upload, rel, isRealPdf, removeFile };
