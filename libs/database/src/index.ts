export * from './lib/config/database';
export * from './lib/models';
export * from './lib/repositories';
export * from './lib/initializeDatabase';
export * from './lib/types';
import { sequelize } from './lib/config/database';
import { applyAssociations } from './lib/models/associations';

applyAssociations();

export { sequelize };
