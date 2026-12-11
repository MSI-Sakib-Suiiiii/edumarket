// Creates the edumarket database and loads demo data: npm run db:setup
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

(async () => {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    multipleStatements: true,
  });
  for (const file of ['schema.sql', 'seed.sql']) {
    const sql = fs.readFileSync(path.join(__dirname, '..', 'database', file), 'utf8');
    process.stdout.write(`Running ${file} ... `);
    await conn.query(sql);
    console.log('done');
  }
  await conn.end();
  console.log('\nDatabase "edumarket" is ready. Start the app with: npm run dev');
})().catch((err) => {
  console.error('\nDatabase setup failed:', err.message);
  console.error('Is MySQL running in the XAMPP Control Panel, and are DB_USER / DB_PASSWORD in .env correct?');
  process.exit(1);
});
