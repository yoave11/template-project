'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS "reconciliations" (
        id SERIAL PRIMARY KEY,
        address VARCHAR(42) NOT NULL,
        "syncId" INTEGER REFERENCES "syncs" (id) ON DELETE SET NULL,
        status VARCHAR(32) NOT NULL,
        explanation TEXT NOT NULL,
        actions JSONB NOT NULL DEFAULT '[]'::jsonb,
        "prUrl" TEXT,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await queryInterface.sequelize.query(`
      CREATE INDEX IF NOT EXISTS "idx_reconciliations_address" ON "reconciliations" (address);
    `);
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query(`DROP TABLE IF EXISTS "reconciliations";`);
  },
};
