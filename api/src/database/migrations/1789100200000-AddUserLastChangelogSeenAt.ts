import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddUserLastChangelogSeenAt1789100200000 implements MigrationInterface {
  name = 'AddUserLastChangelogSeenAt1789100200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
      ADD COLUMN "last_changelog_seen_at" TIMESTAMP WITH TIME ZONE
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
      DROP COLUMN IF EXISTS "last_changelog_seen_at"
    `);
  }
}
