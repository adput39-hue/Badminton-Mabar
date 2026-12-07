-- Turn Int: tanggal turnamen (YYYY-MM-DD) untuk filter di Match Controller.
-- Aman dijalankan berulang (idempotent).

ALTER TABLE "internal_tournaments" ADD COLUMN IF NOT EXISTS "event_date" TEXT NOT NULL DEFAULT '';

UPDATE "internal_tournaments"
SET "event_date" = to_char(CURRENT_DATE, 'YYYY-MM-DD')
WHERE "event_date" IS NULL OR "event_date" = '';
