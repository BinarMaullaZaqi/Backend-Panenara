import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddOutsideModelColumnsToLelangAndLotDraft1798471000000
  implements MigrationInterface
{
  name = 'AddOutsideModelColumnsToLelangAndLotDraft1798471000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."lelang"
      ADD COLUMN IF NOT EXISTS "foto_path" character varying(255) NULL,
      ADD COLUMN IF NOT EXISTS "is_outside_model" boolean NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS "sumber_grade" character varying(30) NOT NULL DEFAULT 'AI_MODEL'
    `);
    await queryRunner.query(`
      ALTER TABLE "public"."lelang"
      ALTER COLUMN "confidence_score" DROP NOT NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "public"."lot_draft"
      ADD COLUMN IF NOT EXISTS "foto_path" character varying(255) NULL,
      ADD COLUMN IF NOT EXISTS "is_outside_model" boolean NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS "sumber_grade" character varying(30) NOT NULL DEFAULT 'AI_MODEL'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."lot_draft"
      DROP COLUMN IF EXISTS "sumber_grade",
      DROP COLUMN IF EXISTS "is_outside_model",
      DROP COLUMN IF EXISTS "foto_path"
    `);
    await queryRunner.query(`
      ALTER TABLE "public"."lelang"
      ALTER COLUMN "confidence_score" SET NOT NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "public"."lelang"
      DROP COLUMN IF EXISTS "sumber_grade",
      DROP COLUMN IF EXISTS "is_outside_model",
      DROP COLUMN IF EXISTS "foto_path"
    `);
  }
}
