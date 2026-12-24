require('dotenv').config({ quiet: true });
const path = require('path');
const http = require('http');
const express = require('express');
const helmet = require('helmet');
const multer = require('multer');
const db = require('./config/db');
const storage = require('./utils/storage');
const { migrate } = require('./utils/migrate');
const initSocket = require('./socket');

if (process.env.NODE_ENV === 'production' && (process.env.JWT_SECRET || '').length < 32) {
  console.error('JWT_SECRET must be set to a long random string (32+ characters) in production.');
  process.exit(1);
}

const app = express();
app.set('trust proxy', 1); // behind Render's proxy
const ROOT = path.join(__dirname, '..');
const nm = (p) => path.join(ROOT, 'node_modules', p);

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      'default-src': ["'self'"],
      'script-src': ["'self'"],
      'style-src': ["'self'", "'unsafe-inline'"],
      'img-src': ["'self'", 'data:', 'blob:'],
      'font-src': ["'self'", 'data:'],
      'connect-src': ["'self'", 'ws:', 'wss:'],
      'frame-src': ["'self'", 'blob:'],
      'object-src': ["'none'"],
    },
  },
  crossOriginEmbedderPolicy: false,
}));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false }));

// ---------- static files ----------
app.use(express.static(path.join(ROOT, 'public'), { extensions: ['html'] }));
// Listing photos are public. Names are unique per upload, so browsers may cache them for a long time.
app.get('/media/images/:name', (req, res, next) => {
  if (!/^[\w.-]+$/.test(req.params.name)) return next();
  storage.send(res, `images/${req.params.name}`, { cache: 'public, max-age=31536000, immutable' }).catch(next);
});
// Demo listing pictures ship with the repository (storage/seed/images).
app.get('/media/seed/images/:name', (req, res, next) => {
  if (!/^[\w.-]+$/.test(req.params.name)) return next();
  storage.send(res, `seed/images/${req.params.name}`, { cache: 'public, max-age=86400' }).catch(next);
});
app.use('/vendor/chart.js', express.static(nm('chart.js/dist')));
app.use('/vendor/jsqr', express.static(nm('jsqr/dist')));
app.use('/vendor/fonts/fraunces', express.static(nm('@fontsource-variable/fraunces')));
app.use('/vendor/fonts/instrument-sans', express.static(nm('@fontsource/instrument-sans')));
app.use('/vendor/fonts/plex-mono', express.static(nm('@fontsource/ibm-plex-mono')));

// ---------- API ----------
app.use('/api/auth', require('./routes/auth'));
app.use('/api/listings', require('./routes/listings'));
app.use('/api/orders', require('./routes/orders'));
app.use('/api/tutoring', require('./routes/tutoring'));
app.use('/api/calls', require('./routes/calls').router);
app.use('/api/wishlist', require('./routes/wishlist'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/push', require('./routes/push'));
app.use('/api/chat', require('./routes/chat'));
app.use('/api/reports', require('./routes/reports'));
app.use('/api/seller', require('./routes/seller'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api', require('./routes/public'));

app.get('/api/health', async (req, res) => {
  await db.query('SELECT 1');
  res.json({ ok: true });
});
app.use('/api', (req, res) => res.status(404).json({ error: 'API route not found.' }));
app.use((req, res) => res.status(404).sendFile(path.join(ROOT, 'public', '404.html')));

// ---------- errors ----------
// Express 5 forwards errors thrown in async handlers here automatically.
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'File is too large (max 15 MB).' : err.message });
  }
  if (err.status) return res.status(err.status).json({ error: err.message });
  if (err.message && /must be a PDF|must be JPG/.test(err.message)) return res.status(400).json({ error: err.message });
  if (err.code === 'ECONNREFUSED' || err.code === 'ER_BAD_DB_ERROR' || err.code === 'ER_ACCESS_DENIED_ERROR') {
    console.error('Database error:', err.code);
    return res.status(503).json({ error: 'Database is not reachable. Start MySQL in XAMPP and run npm run db:setup.' });
  }
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server.' });
});

const server = http.createServer(app);
initSocket(server);

const PORT = Number(process.env.PORT || 3000);
server.listen(PORT, async () => {
  console.log(`EduMarket running at http://localhost:${PORT}`);
  try {
    await db.query('SELECT 1');
    console.log('Connected to MySQL database:', process.env.DB_NAME || 'edumarket');
  } catch (err) {
    console.warn(`Could not connect to MySQL (${err.code}). Start MySQL in XAMPP, then run: npm run db:setup`);
    return;
  }
  try {
    await migrate();
  } catch (err) {
    console.error('Database migration failed:', err.message);
  }
});

module.exports = server;
