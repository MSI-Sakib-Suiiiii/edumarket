const mysql = require('mysql2/promise');
const { dbConfig, TIME_ZONE } = require('./dbConfig');

const pool = mysql.createPool({
  ...dbConfig(),
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true, // keep DATETIME as "YYYY-MM-DD HH:MM:SS" (no timezone shifting)
  decimalNumbers: true,
});

// Same time zone on every pooled connection (see dbConfig.js).
pool.pool.on('connection', (conn) => conn.query('SET time_zone = ?', [TIME_ZONE]));

module.exports = pool;
