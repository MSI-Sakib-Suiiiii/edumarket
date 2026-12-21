const mysql = require('mysql2/promise');
const { dbConfig } = require('./dbConfig');

const pool = mysql.createPool({
  ...dbConfig(),
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true, // keep DATETIME as "YYYY-MM-DD HH:MM:SS" (no timezone shifting)
  decimalNumbers: true,
});

module.exports = pool;
