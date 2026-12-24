// MySQL connection settings, shared by the app and scripts/db-setup.js.
// Locally (XAMPP) the DB_* variables are enough. For a hosted database such as
// Aiven, either paste its service URI into DATABASE_URL, or set DB_* plus
// DB_SSL=true. Put the provider's CA certificate in DB_SSL_CA (the PEM text)
// so the server's identity is checked as well.
function dbConfig({ withDatabase = true } = {}) {
  let cfg = {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
  };
  let ssl = process.env.DB_SSL === 'true';
  if (process.env.DATABASE_URL) {
    const u = new URL(process.env.DATABASE_URL);
    cfg = { host: u.hostname, port: Number(u.port || 3306), user: decodeURIComponent(u.username), password: decodeURIComponent(u.password) };
    if (/ssl-mode=(required|verify)/i.test(u.search)) ssl = true;
  }
  const ca = process.env.DB_SSL_CA?.replace(/\\n/g, '\n');
  if (ca) cfg.ssl = { ca, rejectUnauthorized: true };
  else if (ssl) cfg.ssl = { rejectUnauthorized: false }; // encrypted, but the certificate is not checked
  if (withDatabase) cfg.database = process.env.DB_NAME || 'edumarket'; // schema.sql always creates "edumarket"
  return cfg;
}

// Dates are stored and shown as campus time. Hosted MySQL runs in UTC, so every
// connection is switched to this offset (Bangladesh by default).
const TIME_ZONE = process.env.DB_TIME_ZONE || '+06:00';
const setTimeZone = (conn) => conn.query('SET time_zone = ?', [TIME_ZONE]);

const isLocalHost = (host) => ['localhost', '127.0.0.1', '::1'].includes(host);

module.exports = { dbConfig, isLocalHost, setTimeZone, TIME_ZONE };
