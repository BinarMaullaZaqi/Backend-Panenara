import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateLelangAndBidTables1798464000000 implements MigrationInterface {
  name = 'CreateLelangAndBidTables1798464000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "public"."lelang" (
        "id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        "petaniId" bigint NOT NULL REFERENCES "public"."users"("id") ON DELETE CASCADE,
        "komoditas" character varying(100) NOT NULL,
        "jumlah_kg" numeric(10, 2) NOT NULL,
        "harga_awal" numeric(12, 2) NOT NULL,
        "grade" character varying(10) NOT NULL CHECK ("grade" IN ('GOOD', 'BAD')),
        "confidence_score" double precision NOT NULL,
        "predicted_price" numeric(12, 2) NULL,
        "durasi_jam" integer NOT NULL,
        "status" character varying(20) NOT NULL DEFAULT 'DRAFT',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "public"."bid" (
        "id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        "lelangId" bigint NOT NULL REFERENCES "public"."lelang"("id") ON DELETE CASCADE,
        "bidderId" bigint NOT NULL REFERENCES "public"."users"("id") ON DELETE CASCADE,
        "nominal" numeric(12, 2) NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "public"."bid"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "public"."lelang"`);
  }
}
