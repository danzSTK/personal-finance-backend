import { MigrationInterface, QueryRunner } from 'typeorm';

export class ContractEmailVerificationOriginDefault1789100000000 implements MigrationInterface {
  name = 'ContractEmailVerificationOriginDefault1789100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "email_verification_challenges"
      ALTER COLUMN "origin" DROP DEFAULT
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "email_verification_challenges"
      ALTER COLUMN "origin" SET DEFAULT 'LEGACY_UNKNOWN'
    `);
  }
}
