require('./env');
const mysql = require('mysql2/promise');

let pool;

function getPool() {
  if (!pool) {
    if (!process.env.DB_HOST) {
      console.error('Database config error: DB_HOST is not set (checked process.env, .env.local, and .env)');
    }
    const useSsl = process.env.DB_SSL !== 'false';
    pool = mysql.createPool({
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT || 4000),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME || 'cit_find_db',
      waitForConnections: true,
      connectionLimit: 5,
      queueLimit: 0,
      timezone: 'Z',
      ssl: useSsl ? { minVersion: 'TLSv1.2', rejectUnauthorized: true } : undefined,
    });

    pool.on('connection', (connection) => {
      connection.query("SET time_zone = '+00:00'");
    });
  }
  return pool;
}

module.exports = { getPool };
