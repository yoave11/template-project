'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS "metrics" (
        "id" SERIAL PRIMARY KEY,
        "instanceId" VARCHAR(63) NOT NULL,
        "timestamp" TIMESTAMPTZ NOT NULL,
        "metricName" VARCHAR(63) NOT NULL,
        "statistic" VARCHAR(31) NOT NULL,
        "value" DOUBLE PRECISION NOT NULL,
        "unit" VARCHAR(31) NOT NULL,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await queryInterface.sequelize.query(`
      CREATE INDEX IF NOT EXISTS "idx_metrics_instanceId" ON "metrics" ("instanceId");
    `);
    await queryInterface.sequelize.query(`
      CREATE INDEX IF NOT EXISTS "idx_metrics_lookup" ON "metrics" ("instanceId", "metricName", "statistic", "timestamp");
    `);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.sequelize.query(`DROP TABLE IF EXISTS "metrics";`);
  },
};
