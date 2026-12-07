-- Turn Int: kategori pasangan per sisi pertandingan (mis. 'D-E').
-- Aman dijalankan berulang (idempotent).

ALTER TABLE "internal_matches" ADD COLUMN IF NOT EXISTS "category_1" TEXT;
ALTER TABLE "internal_matches" ADD COLUMN IF NOT EXISTS "category_2" TEXT;
