import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMessageIdToTelemetryReadings1796000000000 implements MigrationInterface {
  name = 'AddMessageIdToTelemetryReadings1796000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "telemetry_readings"
      ADD COLUMN IF NOT EXISTS "message_id" character varying(128)
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_telemetry_readings_device_message_id"
      ON "telemetry_readings" ("device_id", "message_id")
      WHERE "message_id" IS NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_telemetry_readings_device_message_id"
    `);
    await queryRunner.query(`
      ALTER TABLE "telemetry_readings"
      DROP COLUMN IF EXISTS "message_id"
    `);
  }
}
