import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddGoogleAuthToUsers1798442600000 implements MigrationInterface {
  name = 'AddGoogleAuthToUsers1798442600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."users"
      ALTER COLUMN "password_hash" DROP NOT NULL
    `);

    await queryRunner.query(`
      ALTER TABLE "public"."users"
      ADD COLUMN IF NOT EXISTS "google_id" character varying(255) NULL
    `);

    await queryRunner.query(`
      ALTER TABLE "public"."users"
      ADD COLUMN IF NOT EXISTS "foto_profil" text NULL
    `);

    await queryRunner.query(`
      ALTER TABLE "public"."users"
      ADD COLUMN IF NOT EXISTS "provider" character varying(20) NOT NULL DEFAULT 'local'
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1
          FROM pg_constraint
          WHERE conname = 'users_google_id_key'
            AND conrelid = 'public.users'::regclass
        ) THEN
          ALTER TABLE "public"."users"
          ADD CONSTRAINT "users_google_id_key" UNIQUE ("google_id");
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1
          FROM pg_constraint
          WHERE conname = 'cek_provider_user'
            AND conrelid = 'public.users'::regclass
        ) THEN
          ALTER TABLE "public"."users"
          ADD CONSTRAINT "cek_provider_user"
          CHECK ("provider" IN ('local', 'google', 'both'));
        END IF;
      END $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."users"
      DROP CONSTRAINT IF EXISTS "cek_provider_user"
    `);

    await queryRunner.query(`
      ALTER TABLE "public"."users"
      DROP CONSTRAINT IF EXISTS "users_google_id_key"
    `);

    await queryRunner.query(`
      ALTER TABLE "public"."users"
      DROP COLUMN IF EXISTS "provider"
    `);

    await queryRunner.query(`
      ALTER TABLE "public"."users"
      DROP COLUMN IF EXISTS "foto_profil"
    `);

    await queryRunner.query(`
      ALTER TABLE "public"."users"
      DROP COLUMN IF EXISTS "google_id"
    `);

    // Akan gagal secara aman jika masih ada akun Google tanpa password lokal,
    // sehingga data pengguna tidak terhapus diam-diam saat rollback.
    await queryRunner.query(`
      ALTER TABLE "public"."users"
      ALTER COLUMN "password_hash" SET NOT NULL
    `);
  }
}
