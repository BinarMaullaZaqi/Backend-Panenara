import { MigrationInterface, QueryRunner } from 'typeorm';

export class AllowGuestRoleInUsers1798463500000 implements MigrationInterface {
  name = 'AllowGuestRoleInUsers1798463500000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."users"
      DROP CONSTRAINT IF EXISTS "cek_role"
    `);

    await queryRunner.query(`
      ALTER TABLE "public"."users"
      ADD CONSTRAINT "cek_role"
      CHECK (
        ("role" IS NULL) OR
        (("role")::text = ANY (
          ARRAY[
            'guest'::character varying,
            'super_admin'::character varying,
            'admin'::character varying,
            'petani'::character varying,
            'pembeli_investor'::character varying
          ]::text[]
        ))
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Rollback aman: akan gagal jika masih ada baris dengan role = 'guest',
    // sehingga data pengguna tidak terhapus atau berubah diam-diam.
    await queryRunner.query(`
      ALTER TABLE "public"."users"
      DROP CONSTRAINT IF EXISTS "cek_role"
    `);

    await queryRunner.query(`
      ALTER TABLE "public"."users"
      ADD CONSTRAINT "cek_role"
      CHECK (
        ("role" IS NULL) OR
        (("role")::text = ANY (
          ARRAY[
            'super_admin'::character varying,
            'admin'::character varying,
            'petani'::character varying,
            'pembeli_investor'::character varying
          ]::text[]
        ))
      )
    `);
  }
}
