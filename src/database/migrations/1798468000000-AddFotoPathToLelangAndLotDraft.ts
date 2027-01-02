import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddFotoPathToLelangAndLotDraft1798468000000
  implements MigrationInterface
{
  name = 'AddFotoPathToLelangAndLotDraft1798468000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."lelang"
      ADD COLUMN IF NOT EXISTS "foto_path" character varying(255) NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "public"."lot_draft"
      ADD COLUMN IF NOT EXISTS "foto_path" character varying(255) NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."lot_draft"
      DROP COLUMN IF EXISTS "foto_path"
    `);
    await queryRunner.query(`
      ALTER TABLE "public"."lelang"
      DROP COLUMN IF EXISTS "foto_path"
    `);
  }
}
