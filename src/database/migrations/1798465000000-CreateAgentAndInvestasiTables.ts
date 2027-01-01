import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAgentAndInvestasiTables1798465000000
  implements MigrationInterface
{
  name = 'CreateAgentAndInvestasiTables1798465000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "public"."lot_draft" (
        "id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        "petani_id" bigint NOT NULL REFERENCES "public"."users"("id") ON DELETE CASCADE,
        "komoditas" character varying(100) NULL,
        "jumlah_kg" numeric(10, 2) NULL,
        "harga_awal" numeric(12, 2) NULL,
        "grade" character varying(10) NULL CHECK ("grade" IS NULL OR "grade" IN ('GOOD', 'BAD')),
        "confidence_score" double precision NULL,
        "durasi_jam" integer NULL,
        "catatan_ai" text NULL,
        "status" character varying(20) NOT NULL DEFAULT 'DRAFT',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "public"."investasi" (
        "id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        "petani_id" bigint NOT NULL REFERENCES "public"."users"("id") ON DELETE CASCADE,
        "judul" character varying(150) NOT NULL,
        "komoditas" character varying(100) NOT NULL,
        "luas_lahan_ha" numeric(10, 2) NULL,
        "deskripsi" text NULL,
        "total_rab" numeric(14, 2) NOT NULL DEFAULT 0,
        "dana_terkumpul" numeric(14, 2) NOT NULL DEFAULT 0,
        "estimasi_panen_hari" integer NOT NULL DEFAULT 90,
        "bagi_hasil_persen" numeric(5, 2) NULL,
        "status" character varying(20) NOT NULL DEFAULT 'DRAFT',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "public"."rab_item" (
        "id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        "investasi_id" bigint NOT NULL REFERENCES "public"."investasi"("id") ON DELETE CASCADE,
        "kategori" character varying(50) NOT NULL,
        "nama_item" character varying(150) NOT NULL,
        "jumlah" numeric(10, 2) NOT NULL,
        "satuan" character varying(30) NOT NULL,
        "harga_satuan" numeric(12, 2) NOT NULL,
        "subtotal" numeric(14, 2) NOT NULL,
        "catatan" text NULL,
        "created_at" timestamptz NOT NULL DEFAULT now()
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "public"."agent_log" (
        "id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        "petani_id" bigint NOT NULL REFERENCES "public"."users"("id") ON DELETE CASCADE,
        "workflow" character varying(30) NOT NULL,
        "provider" character varying(50) NOT NULL,
        "steps_count" integer NOT NULL DEFAULT 0,
        "tool_calls" jsonb NULL,
        "user_message" text NOT NULL,
        "agent_reply" text NOT NULL,
        "target_id" bigint NULL,
        "created_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "public"."agent_log"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "public"."rab_item"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "public"."investasi"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "public"."lot_draft"`);
  }
}
