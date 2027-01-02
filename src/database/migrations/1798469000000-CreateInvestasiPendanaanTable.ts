import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateInvestasiPendanaanTable1798469000000
  implements MigrationInterface
{
  name = 'CreateInvestasiPendanaanTable1798469000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "public"."investasi_pendanaan" (
        "id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        "investasi_id" bigint NOT NULL REFERENCES "public"."investasi"("id") ON DELETE CASCADE,
        "investor_id" bigint NOT NULL REFERENCES "public"."users"("id") ON DELETE CASCADE,
        "nominal" numeric(14, 2) NOT NULL,
        "porsi_persen" numeric(7, 4) NULL,
        "nominal_bagi_hasil" numeric(14, 2) NULL,
        "bukti_transfer_path" character varying(255) NULL,
        "status" character varying(30) NOT NULL DEFAULT 'MENUNGGU_PEMBAYARAN',
        "catatan_admin" text NULL,
        "verified_by" bigint NULL REFERENCES "public"."users"("id") ON DELETE SET NULL,
        "verified_at" timestamptz NULL,
        "settled_by" bigint NULL REFERENCES "public"."users"("id") ON DELETE SET NULL,
        "settled_at" timestamptz NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "public"."investasi_pendanaan"`,
    );
  }
}
