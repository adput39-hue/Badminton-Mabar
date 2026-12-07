-- Turnamen Internal (Turn Int)
-- Tabel mandiri, tidak memakai tabel members/teams/tournaments yang sudah ada.
-- Aman dijalankan berulang (idempotent).

CREATE TABLE IF NOT EXISTS "internal_tournaments" (
  "id" TEXT NOT NULL,
  "pb_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "target_score" INTEGER NOT NULL DEFAULT 30,
  "court_count" INTEGER NOT NULL DEFAULT 4,
  "round_count" INTEGER NOT NULL DEFAULT 9,
  "win_points" INTEGER NOT NULL DEFAULT 3,
  "loss_points" INTEGER NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL DEFAULT 'active',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "internal_tournaments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "internal_teams" (
  "id" TEXT NOT NULL,
  "tournament_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "color" TEXT NOT NULL DEFAULT '#0d9488',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "internal_teams_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "internal_players" (
  "id" TEXT NOT NULL,
  "tournament_id" TEXT NOT NULL,
  "team_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "class" TEXT NOT NULL DEFAULT 'D',
  "gender" TEXT NOT NULL DEFAULT 'L',
  "note" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "internal_players_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "internal_matches" (
  "id" TEXT NOT NULL,
  "tournament_id" TEXT NOT NULL,
  "round" INTEGER NOT NULL DEFAULT 1,
  "court" INTEGER NOT NULL DEFAULT 1,
  "team1_id" TEXT,
  "team2_id" TEXT,
  "p1a_id" TEXT,
  "p1b_id" TEXT,
  "p2a_id" TEXT,
  "p2b_id" TEXT,
  "score_1" INTEGER,
  "score_2" INTEGER,
  "winner_team" INTEGER,
  "status" TEXT NOT NULL DEFAULT 'BELUM LENGKAP',
  "note" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "internal_matches_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "internal_tournaments_pb_id_idx" ON "internal_tournaments"("pb_id");
CREATE INDEX IF NOT EXISTS "internal_teams_tournament_id_idx" ON "internal_teams"("tournament_id");
CREATE INDEX IF NOT EXISTS "internal_players_tournament_id_idx" ON "internal_players"("tournament_id");
CREATE INDEX IF NOT EXISTS "internal_players_team_id_idx" ON "internal_players"("team_id");
CREATE INDEX IF NOT EXISTS "internal_matches_tournament_id_idx" ON "internal_matches"("tournament_id");
CREATE INDEX IF NOT EXISTS "internal_matches_round_court_idx" ON "internal_matches"("round", "court");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'internal_tournaments_pb_fkey') THEN
    ALTER TABLE "internal_tournaments" ADD CONSTRAINT "internal_tournaments_pb_fkey"
      FOREIGN KEY ("pb_id") REFERENCES "pb"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'internal_teams_tournament_fkey') THEN
    ALTER TABLE "internal_teams" ADD CONSTRAINT "internal_teams_tournament_fkey"
      FOREIGN KEY ("tournament_id") REFERENCES "internal_tournaments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'internal_players_tournament_fkey') THEN
    ALTER TABLE "internal_players" ADD CONSTRAINT "internal_players_tournament_fkey"
      FOREIGN KEY ("tournament_id") REFERENCES "internal_tournaments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'internal_players_team_fkey') THEN
    ALTER TABLE "internal_players" ADD CONSTRAINT "internal_players_team_fkey"
      FOREIGN KEY ("team_id") REFERENCES "internal_teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'internal_matches_tournament_fkey') THEN
    ALTER TABLE "internal_matches" ADD CONSTRAINT "internal_matches_tournament_fkey"
      FOREIGN KEY ("tournament_id") REFERENCES "internal_tournaments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'internal_matches_team1_fkey') THEN
    ALTER TABLE "internal_matches" ADD CONSTRAINT "internal_matches_team1_fkey"
      FOREIGN KEY ("team1_id") REFERENCES "internal_teams"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'internal_matches_team2_fkey') THEN
    ALTER TABLE "internal_matches" ADD CONSTRAINT "internal_matches_team2_fkey"
      FOREIGN KEY ("team2_id") REFERENCES "internal_teams"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'internal_matches_p1a_fkey') THEN
    ALTER TABLE "internal_matches" ADD CONSTRAINT "internal_matches_p1a_fkey"
      FOREIGN KEY ("p1a_id") REFERENCES "internal_players"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'internal_matches_p1b_fkey') THEN
    ALTER TABLE "internal_matches" ADD CONSTRAINT "internal_matches_p1b_fkey"
      FOREIGN KEY ("p1b_id") REFERENCES "internal_players"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'internal_matches_p2a_fkey') THEN
    ALTER TABLE "internal_matches" ADD CONSTRAINT "internal_matches_p2a_fkey"
      FOREIGN KEY ("p2a_id") REFERENCES "internal_players"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'internal_matches_p2b_fkey') THEN
    ALTER TABLE "internal_matches" ADD CONSTRAINT "internal_matches_p2b_fkey"
      FOREIGN KEY ("p2b_id") REFERENCES "internal_players"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
