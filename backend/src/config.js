const path = require('path');
const dotenv = require('dotenv');

// Load Neon variables from the project root.
dotenv.config({
  path: path.resolve(__dirname, '../../.env.local'),
});

// Load backend settings such as PORT and JWT_SECRET.
dotenv.config({
  path: path.resolve(__dirname, '../.env'),
});

module.exports = {
  port: Number(process.env.PORT || 5000),
  jwtSecret: process.env.JWT_SECRET || 'gazevoice_dev_secret_change_in_production_2026',
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',

  // PostgreSQL connection
  databaseUrl: process.env.DATABASE_URL || null,
  databaseUrlUnpooled: process.env.DATABASE_URL_UNPOOLED || null,

  // Retained temporarily for SQLite backup and migration.
  dbPath: path.resolve(
    __dirname,
    '..',
    process.env.DB_PATH || './data/gazevoice.db'
  ),
};
