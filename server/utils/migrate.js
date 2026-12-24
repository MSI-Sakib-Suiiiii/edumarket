// Applies database/migrations/*.sql that have not run yet, in file-name order.
// schema.sql always describes the full, current database; migrations bring an
// existing database (such as the live one) up to date without losing data.
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const { dbConfig, setTimeZone } = require('../config/dbConfig');

const DIR = path.join(__dirname, '..', '..', 'database', 'migrations');
const list = () => fs.readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort();
const TABLE = `CREATE TABLE IF NOT EXISTS schema_migrations (
  name VARCHAR(190) NOT NULL PRIMARY KEY,
  applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB`;

async function migrate({ markAllApplied = false, log = console.log } = {}) {
  const conn = await mysql.createConnection({ ...dbConfig(), multipleStatements: true });
  try {
    await setTimeZone(conn);
    await conn.query(TABLE);
    const [rows] = await conn.query('SELECT name FROM schema_migrations');
    const done = new Set(rows.map((r) => r.name));
    const applied = [];
    for (const name of list()) {
      if (done.has(name)) continue;
      if (!markAllApplied) await conn.query(fs.readFileSync(path.join(DIR, name), 'utf8'));
      await conn.query('INSERT INTO schema_migrations (name) VALUES (?)', [name]);
      applied.push(name);
    }
    if (applied.length && !markAllApplied) log(`Applied migrations: ${applied.join(', ')}`);
    return applied;
  } finally {
    await conn.end();
  }
}

module.exports = { migrate };
