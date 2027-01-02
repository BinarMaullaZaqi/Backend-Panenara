import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateRatingsAndProgressTanamTables1798470000000
  implements MigrationInterface
{
  name = 'CreateRatingsAndProgressTanamTables1798470000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "public"."ratings" (
        "id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        "rekber_id" bigint NOT NULL REFERENCES "public"."rekber_transaksi"("id") ON DELETE CASCADE,
        "reviewer_id" bigint NOT NULL REFERENCES "public"."users"("id") ON DELETE CASCADE,
        "target_user_id" bigint NOT NULL REFERENCES "public"."users"("id") ON DELETE CASCADE,
        "skor" integer NOT NULL,
        "ulasan" text NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "uq_ratings_rekber_reviewer" UNIQUE ("rekber_id", "reviewer_id")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "public"."progress_tanam" (
        "id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        "investasi_id" bigint NOT NULL REFERENCES "public"."investasi"("id") ON DELETE CASCADE,
        "petani_id" bigint NOT NULL REFERENCES "public"."users"("id") ON DELETE CASCADE,
        "fase" character varying(50) NOT NULL,
        "persentase" integer NOT NULL,
        "catatan" text NOT NULL,
        "foto_path" character varying(255) NULL,
        "created_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "public"."progress_tanam"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "public"."ratings"`);
  }
}
