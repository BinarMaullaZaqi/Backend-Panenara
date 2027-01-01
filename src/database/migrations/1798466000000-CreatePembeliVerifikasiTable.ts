import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePembeliVerifikasiTable1798466000000
  implements MigrationInterface
{
  name = 'CreatePembeliVerifikasiTable1798466000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "public"."pembeli_verifikasi" (
        "id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        "user_id" bigint NOT NULL UNIQUE REFERENCES "public"."users"("id") ON DELETE CASCADE,
        "alamat" text NOT NULL,
        "nama_usaha" character varying(150) NULL,
        "ktp_file_path" character varying NOT NULL,
        "npwp_file_path" character varying NOT NULL,
        "selfie_file_path" character varying NOT NULL,
        "surat_usaha_file_path" character varying NULL,
        "status" character varying NOT NULL DEFAULT 'menunggu',
        "verifikasi_by" bigint NULL REFERENCES "public"."users"("id") ON DELETE SET NULL,
        "verifikasi_at" timestamptz NULL,
        "catatan" text NULL,
        "created_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "public"."pembeli_verifikasi"`);
  }
}
