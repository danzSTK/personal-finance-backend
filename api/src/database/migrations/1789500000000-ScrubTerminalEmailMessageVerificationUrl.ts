import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Data-only migration (no schema change) for issue #182.
 *
 * Messages that already reached a terminal state no longer need the verification link, which carries a
 * raw e-mail verification token. Non-terminal rows are intentionally untouched: the worker still needs the
 * value (plaintext legacy or encrypted envelope) to send them.
 *
 * Idempotent: only rows that still hold the key are updated. The table is small and append-mostly, so a
 * single statement keeps row locks short. `trg_email_messages_updated_at` bumps `updated_at` on the touched rows.
 */
export class ScrubTerminalEmailMessageVerificationUrl1789500000000 implements MigrationInterface {
  name = 'ScrubTerminalEmailMessageVerificationUrl1789500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "email_messages"
      SET "template_params" = "template_params" - 'verification_url'
      WHERE "status" IN ('SENT', 'FAILED_PERMANENT', 'CANCELED')
        AND "template_params" ? 'verification_url'
    `);
  }

  public async down(): Promise<void> {
    // No-op by design: the removed values were credentials discarded for security and cannot (and must not)
    // be restored. Code N does not read them from terminal rows.
  }
}
