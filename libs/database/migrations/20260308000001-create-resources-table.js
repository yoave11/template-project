'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS "resources" (
        "resourceId" VARCHAR(255) PRIMARY KEY,
        "instanceId" VARCHAR(63) NOT NULL UNIQUE,
        "typeName" VARCHAR(63) NOT NULL,
        "region" VARCHAR(63) NOT NULL,
        "monthlyCost" DECIMAL(10,2) NOT NULL DEFAULT 0,
        "availabilityZone" VARCHAR(63),
        "cpuArchitecture" VARCHAR(63),
        "ebsOptimized" BOOLEAN NOT NULL DEFAULT false,
        "instanceLifecycle" VARCHAR(63),
        "instanceType" VARCHAR(63),
        "maximumBandwidthInMbps" INTEGER,
        "memorySizeInMib" INTEGER,
        "networkBandwidth" VARCHAR(63),
        "platformDetails" VARCHAR(255),
        "publicDnsName" VARCHAR(255),
        "state" VARCHAR(31) NOT NULL,
        "tenancy" VARCHAR(63),
        "vcpus" INTEGER,
        "vpcId" VARCHAR(63),
        "creationTime" TIMESTAMPTZ,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await queryInterface.sequelize.query(`
      CREATE INDEX IF NOT EXISTS "idx_resources_instanceId" ON "resources" ("instanceId");
    `);
    await queryInterface.sequelize.query(`
      CREATE INDEX IF NOT EXISTS "idx_resources_state" ON "resources" ("state");
    `);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.sequelize.query(`DROP TABLE IF EXISTS "resources";`);
  },
};
