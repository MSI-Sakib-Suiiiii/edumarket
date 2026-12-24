// Creates the edumarket database and loads demo data: npm run db:setup
// WARNING: this deletes the whole "edumarket" database first.
//
// For a hosted database (Aiven), put its settings in .env.production and run
//   npm run db:setup:prod
// That also needs ADMIN_PASSWORD, because the demo admin password is public.
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const { dbConfig, isLocalHost, setTimeZone } = require('../server/config/dbConfig');
const { migrate } = require('../server/utils/migrate');

(async () => {
  const cfg = dbConfig({ withDatabase: false });
  const remote = !isLocalHost(cfg.host);
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (remote) {
    if (!process.argv.includes('--yes')) {
      console.error(`This will DELETE and recreate the edumarket database on ${cfg.host}. Run it again with --yes if that is what you want.`);
      process.exit(1);
    }
    if (!adminPassword || adminPassword.length < 10) {
      console.error('Set ADMIN_PASSWORD (at least 10 characters) for a hosted database. The demo admin password is public.');
      process.exit(1);
    }
  }

  const conn = await mysql.createConnection({ ...cfg, multipleStatements: true });
  await setTimeZone(conn); // demo dates are relative to NOW() in campus time
  for (const file of ['schema.sql', 'seed.sql']) {
    const sql = fs.readFileSync(path.join(__dirname, '..', 'database', file), 'utf8');
    process.stdout.write(`Running ${file} ... `);
    await conn.query(sql);
    console.log('done');
  }
  if (adminPassword) {
    await conn.query("UPDATE edumarket.users SET password_hash = ? WHERE role = 'admin'", [await bcrypt.hash(adminPassword, 10)]);
    console.log('Admin password set from ADMIN_PASSWORD.');
  }
  await conn.end();
  await migrate({ markAllApplied: true }); // schema.sql already includes every migration
  console.log(remote ? `\nDatabase "edumarket" is ready on ${cfg.host}.` : '\nDatabase "edumarket" is ready. Start the app with: npm run dev');
})().catch((err) => {
  console.error('\nDatabase setup failed:', err.message);
  console.error('Is MySQL running (XAMPP Control Panel locally), and are the DB_ settings correct?');
  process.exit(1);
});
