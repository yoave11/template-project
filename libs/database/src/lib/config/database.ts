import { Sequelize, Options } from 'sequelize';

const dbConfig = {
  host: process.env['DB_HOST'] || 'localhost',
  port: parseInt(process.env['DB_PORT'] || '5432'),
  username: process.env['DB_USERNAME'] || 'postgres',
  password: process.env['DB_PASSWORD'] || 'password',
  database: process.env['DB_NAME'] || 'bismarck',
  dialect: 'postgres' as const,
  logging: false,
  pool: {
    max: 5,
    min: 0,
    acquire: 30000,
    idle: 10000,
  },
  define: {
    timestamps: true,
    underscored: false,
    freezeTableName: true,
  },
} as Options;

export const sequelize = process.env['DATABASE_URL']
  ? new Sequelize(process.env['DATABASE_URL'], dbConfig)
  : new Sequelize(dbConfig);

export const testDatabaseConnection = async (): Promise<void> => {
  await sequelize.authenticate();
  console.log('Database connection established successfully');
};

export const closeDatabaseConnection = async (): Promise<void> => {
  await sequelize.close();
};
