'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS "syncs" (
        id SERIAL PRIMARY KEY,
        address VARCHAR(42) NOT NULL,
        "startBlock" BIGINT NOT NULL,
        "endBlock" BIGINT NOT NULL,
        "balanceWei" NUMERIC(78, 0) NOT NULL,
        "balanceBlock" BIGINT NOT NULL,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await queryInterface.sequelize.query(`
      CREATE INDEX IF NOT EXISTS "idx_syncs_address" ON "syncs" (address);
    `);

    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS "transactions" (
        id SERIAL PRIMARY KEY,
        hash VARCHAR(66) NOT NULL UNIQUE,
        "blockNumber" BIGINT NOT NULL,
        "timestamp" TIMESTAMPTZ NOT NULL,
        "fromAddress" VARCHAR(42) NOT NULL,
        "toAddress" VARCHAR(42),
        value NUMERIC(78, 0) NOT NULL,
        gas NUMERIC(78, 0),
        "gasPrice" NUMERIC(78, 0),
        "gasUsed" NUMERIC(78, 0),
        nonce BIGINT,
        "transactionIndex" INTEGER,
        "isError" BOOLEAN NOT NULL DEFAULT FALSE,
        "contractAddress" VARCHAR(42),
        "methodId" VARCHAR(10),
        "functionName" TEXT,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await queryInterface.sequelize.query(`
      CREATE INDEX IF NOT EXISTS "idx_transactions_from" ON "transactions" ("fromAddress");
      CREATE INDEX IF NOT EXISTS "idx_transactions_to" ON "transactions" ("toAddress");
      CREATE INDEX IF NOT EXISTS "idx_transactions_block" ON "transactions" ("blockNumber");
    `);

    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS "sync_transactions" (
        "syncId" INTEGER NOT NULL REFERENCES "syncs" (id) ON DELETE CASCADE,
        "transactionId" INTEGER NOT NULL REFERENCES "transactions" (id) ON DELETE CASCADE,
        PRIMARY KEY ("syncId", "transactionId")
      );
    `);
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query(`
      DROP TABLE IF EXISTS "sync_transactions";
      DROP TABLE IF EXISTS "transactions";
      DROP TABLE IF EXISTS "syncs";
    `);
  },
};
