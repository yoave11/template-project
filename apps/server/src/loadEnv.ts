import * as dotenv from 'dotenv';

/**
 * Loads `.env` as an import side effect.
 *
 * This has to be a module rather than a `dotenv.config()` call in `index.ts`. Imports are
 * evaluated before any statement in the importing module, so a bare call would run *after*
 * `@bismarck/database` had already built its Sequelize instance from an empty environment, and
 * the server would connect to the default host and port instead of the configured one.
 */
dotenv.config();
