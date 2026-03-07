const path = require('path');

const env = process.env.NODE_ENV || 'development';
const envFile = `.env.${env}`;

require('dotenv').config({ path: path.resolve(process.cwd(), envFile) });
require('dotenv').config({ path: path.resolve(process.cwd(), '.env') });

module.exports = {
  development: {
    username: process.env.DB_USERNAME || 'postgres',
    password: process.env.DB_PASSWORD || 'password',
    database: process.env.DB_NAME || 'bismarck',
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432'),
    dialect: 'postgres',
    logging: false,
  },
  production: {
    username: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    host: process.env.DB_HOST,
    port: parseInt(process.env.DB_PORT || '5432'),
    dialect: 'postgres',
    logging: false,
    dialectOptions: process.env.DB_USE_SSL
      ? { ssl: { require: true, rejectUnauthorized: false } }
      : {},
  },
};
