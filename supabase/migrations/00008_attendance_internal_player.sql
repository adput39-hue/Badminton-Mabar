-- Turn Int: peserta Jadwal bisa berasal dari pemain Turn Int (internal_players),
-- bukan hanya anggota. member_id menjadi nullable, tambah internal_player_id.
-- Absensi tetap opsional: baris dibuat dengan status undangan saat peserta dipilih.
-- Aman dijalankan berulang (idempotent).

ALTER TABLE "attendances" ALTER COLUMN "member_id" DROP NOT NULL;
ALTER TABLE "attendances" ADD COLUMN IF NOT EXISTS "internal_player_id" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'attendances_internal_player_id_fkey') THEN
    ALTER TABLE "attendances" ADD CONSTRAINT "attendances_internal_player_id_fkey"
      FOREIGN KEY ("internal_player_id") REFERENCES "internal_players"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "attendances_schedule_internal_player_key" ON "attendances"("schedule_id", "internal_player_id");
CREATE INDEX IF NOT EXISTS "attendances_internal_player_id_idx" ON "attendances"("internal_player_id");
