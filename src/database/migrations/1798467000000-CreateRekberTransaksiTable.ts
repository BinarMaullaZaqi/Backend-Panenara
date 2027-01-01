import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateRekberTransaksiTable1798467000000
  implements MigrationInterface
{
  name = 'CreateRekberTransaksiTable1798467000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "public"."rekber_transaksi" (
        "id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        "lelang_id" bigint NOT NULL UNIQUE REFERENCES "public"."lelang"("id") ON DELETE CASCADE,
        "petani_id" bigint NOT NULL REFERENCES "public"."users"("id") ON DELETE CASCADE,
        "pembeli_id" bigint NOT NULL REFERENCES "public"."users"("id") ON DELETE CASCADE,
        "nominal_total" numeric(14, 2) NOT NULL,
        "biaya_admin" numeric(14, 2) NOT NULL DEFAULT 0,
        "nominal_bersih_petani" numeric(14, 2) NOT NULL,
        "metode_pembayaran" character varying(30) NOT NULL DEFAULT 'MANUAL_TRANSFER',
        "referensi_eksternal" character varying(150) NULL,
        "bukti_transfer_path" character varying NULL,
        "status" character varying(30) NOT NULL DEFAULT 'MENUNGGU_PEMBAYARAN',
        "resi_pengiriman" character varying(100) NULL,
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
      `DROP TABLE IF EXISTS "public"."rekber_transaksi"`,
    );
  }
}
