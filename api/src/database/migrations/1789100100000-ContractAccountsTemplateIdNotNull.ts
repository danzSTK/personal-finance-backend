import { MigrationInterface, QueryRunner } from 'typeorm';

export class ContractAccountsTemplateIdNotNull1789100100000 implements MigrationInterface {
  name = 'ContractAccountsTemplateIdNotNull1789100100000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      WITH legacy_accounts AS (
        SELECT
          "id" AS account_id,
          "user_id",
          COALESCE(NULLIF(BTRIM("name"), ''), 'Conta') AS template_name,
          "color",
          CASE
            WHEN "icon" IS NOT NULL AND CHAR_LENGTH("icon") <= 50 THEN "icon"
            ELSE NULL
          END AS safe_icon,
          gen_random_uuid() AS new_template_id
        FROM "accounts"
        WHERE "template_id" IS NULL
      ),
      inserted_templates AS (
        INSERT INTO "account_templates" (
          "id",
          "template_type",
          "owner_user_id",
          "catalog_key",
          "name",
          "color_token",
          "icon_key",
          "logo_storage_key",
          "bank_code",
          "ispb",
          "is_active"
        )
        SELECT
          new_template_id,
          'CUSTOM',
          "user_id",
          NULL,
          template_name,
          "color",
          safe_icon,
          NULL,
          NULL,
          NULL,
          true
        FROM legacy_accounts
        RETURNING "id"
      )
      UPDATE "accounts" a
      SET "template_id" = la.new_template_id
      FROM legacy_accounts la
      INNER JOIN inserted_templates it ON it."id" = la.new_template_id
      WHERE a."id" = la.account_id
    `);

    await queryRunner.query(`SET CONSTRAINTS "FK_accounts_template" IMMEDIATE`);

    await queryRunner.query(`
      ALTER TABLE "accounts"
      ALTER COLUMN "template_id" SET NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "accounts"
      ALTER COLUMN "template_id" DROP NOT NULL
    `);
  }
}
