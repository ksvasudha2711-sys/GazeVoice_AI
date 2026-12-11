const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

module.exports = {
  port: Number(process.env.PORT || 5000),
  jwtSecret: process.env.JWT_SECRET || 'gazevoice_dev_secret_change_in_production_2026',
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  dbPath: path.resolve(__dirname, '..', process.env.DB_PATH || './data/gazevoice.db'),
};
