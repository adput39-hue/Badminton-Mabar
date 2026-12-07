-- Turn Int: pemain boleh belum diatur timnya (team_id nullable),
-- diisi belakangan lewat edit manual atau tombol Atur Tim Otomatis.
-- Aman dijalankan berulang (idempotent).

ALTER TABLE "internal_players" ALTER COLUMN "team_id" DROP NOT NULL;
