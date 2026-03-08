import { sequelize } from './config/database';

export const initializeDatabase = async (): Promise<void> => {
  await sequelize.authenticate();
  console.log('Database connection established successfully.');
};
