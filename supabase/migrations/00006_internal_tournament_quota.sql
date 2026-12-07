-- Turn Int: setting class dinamis per turnamen (daftar class + kuota),
-- kategori pasangan, dan kuota cowok/cewek. Aman dijalankan berulang.

ALTER TABLE "internal_tournaments" ADD COLUMN IF NOT EXISTS "class_quotas" TEXT NOT NULL DEFAULT '{"D":2,"E":2,"F":3,"G":3}';
ALTER TABLE "internal_tournaments" ADD COLUMN IF NOT EXISTS "pair_categories" TEXT NOT NULL DEFAULT 'D-E,D-F,E-F,G-G,F-G';
ALTER TABLE "internal_tournaments" ADD COLUMN IF NOT EXISTS "quota_male" INTEGER NOT NULL DEFAULT 5;
ALTER TABLE "internal_tournaments" ADD COLUMN IF NOT EXISTS "quota_female" INTEGER NOT NULL DEFAULT 5;

ALTER TABLE "internal_tournaments" DROP COLUMN IF EXISTS "quota_d";
ALTER TABLE "internal_tournaments" DROP COLUMN IF EXISTS "quota_e";
ALTER TABLE "internal_tournaments" DROP COLUMN IF EXISTS "quota_f";
ALTER TABLE "internal_tournaments" DROP COLUMN IF EXISTS "quota_g";

UPDATE "internal_tournaments"
SET "class_quotas" = '{"D":2,"E":2,"F":3,"G":3}'
WHERE "class_quotas" IS NULL OR "class_quotas" = '' OR "class_quotas" = '{}';
