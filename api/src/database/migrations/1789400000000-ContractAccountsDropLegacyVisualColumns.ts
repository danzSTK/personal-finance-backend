import { MigrationInterface, QueryRunner } from 'typeorm';

export class ContractAccountsDropLegacyVisualColumns1789400000000 implements MigrationInterface {
  name = 'ContractAccountsDropLegacyVisualColumns1789400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "accounts"
      DROP COLUMN IF EXISTS "color",
      DROP COLUMN IF EXISTS "icon"
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "accounts"
      ADD COLUMN IF NOT EXISTS "color" character varying(20),
      ADD COLUMN IF NOT EXISTS "icon" character varying(100)
    `);
  }
}
