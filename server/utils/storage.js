// Where uploaded files live.
//
//   FILE_STORAGE=disk  files go to ./storage (default for local development)
//   FILE_STORAGE=db    files go to the `files` table (default in production)
//
// Free hosts such as Render wipe their disk on every restart, so in production
// uploads are kept in MySQL, which survives restarts. The demo files under
// storage/seed are part of the repository and are always read from disk.
// Paths look like "notes/1790000000000-ab12cd34ef56.pdf" in both modes.
const fs = require('fs');
const path = require('path');
const db = require('../config/db');

const ROOT = path.join(__dirname, '..', '..', 'storage');
const DRIVER = process.env.FILE_STORAGE || (process.env.NODE_ENV === 'production' ? 'db' : 'disk');

const MIME = { '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const mimeOf = (relPath) => MIME[path.extname(relPath).toLowerCase()] || 'application/octet-stream';

function diskPath(relPath) {
  const full = path.resolve(ROOT, relPath);
  if (!full.startsWith(ROOT + path.sep)) throw new Error('Bad path');
  return full;
}

async function save(relPath, buffer) {
  if (DRIVER === 'db') {
    await db.query('INSERT INTO files (path, mime, size, data) VALUES (?, ?, ?, ?)', [relPath, mimeOf(relPath), buffer.length, buffer]);
  } else {
    const full = diskPath(relPath);
    await fs.promises.mkdir(path.dirname(full), { recursive: true });
    await fs.promises.writeFile(full, buffer);
  }
}

// Returns the file's bytes, or null if it does not exist.
async function read(relPath) {
  if (!relPath) return null;
  if (DRIVER === 'db' && !relPath.startsWith('seed/')) {
    const [[row]] = await db.query('SELECT data FROM files WHERE path = ?', [relPath]);
    if (row) return row.data;
  }
  try { return await fs.promises.readFile(diskPath(relPath)); } catch { return null; }
}

async function remove(relPath) {
  if (!relPath || relPath.startsWith('seed/')) return;
  if (DRIVER === 'db') await db.query('DELETE FROM files WHERE path = ?', [relPath]).catch(() => {});
  await fs.promises.rm(diskPath(relPath), { force: true }).catch(() => {});
}

// Sends a stored file. `download` gives a file name to save as; otherwise it opens in the browser.
async function send(res, relPath, { download, inline, cache = 'no-store' } = {}) {
  const data = await read(relPath);
  if (!data) return res.status(404).json({ error: 'File not found.' });
  res.type(mimeOf(relPath));
  res.set('Cache-Control', cache);
  res.set('X-Content-Type-Options', 'nosniff');
  if (download) res.attachment(download);
  else if (inline) res.set('Content-Disposition', `inline; filename="${inline}"`);
  res.send(data);
}

module.exports = { save, read, remove, send, mimeOf, DRIVER };
