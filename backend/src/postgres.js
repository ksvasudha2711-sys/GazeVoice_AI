const { Pool } = require('pg');
const config = require('./config');

if (!config.databaseUrl) {
  throw new Error('DATABASE_URL is missing. Check your root .env.local file.');
}

const pool = new Pool({
  connectionString: config.databaseUrl,
  ssl: {
    rejectUnauthorized: false,
  },
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
});

pool.on('error', (err) => {
  console.error('Unexpected PostgreSQL pool error:', err.message);
});

async function query(text, params = []) {
  return pool.query(text, params);
}

async function getOne(text, params = []) {
  const res = await pool.query(text, params);
  return res.rows[0] || null;
}

async function getAll(text, params = []) {
  const res = await pool.query(text, params);
  return res.rows;
}

async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function testConnection() {
  const result = await pool.query('SELECT NOW() AS current_time');
  console.log('Connected to Neon PostgreSQL successfully!');
  console.log('Database time:', result.rows[0].current_time);
}

module.exports = {
  pool,
  query,
  getOne,
  getAll,
  withTransaction,
  testConnection,
};
