import type { ApiInternalMatch, ApiInternalPlayer, ApiInternalTeam } from "@/lib/api-types";

export interface StandingRow {
  teamId: string;
  team: string;
  played: number;
  won: number;
  lost: number;
  points: number;
  scored: number;
  conceded: number;
  diff: number;
  rank: number;
}

export interface PlayerStatRow {
  playerId: string;
  name: string;
  teamId: string;
  team: string;
  class: string;
  gender: string;
  played: number;
  won: number;
  lost: number;
  winRate: number;
  rally: number;
  leaguePoints: number;
  mvp: number;
  rankMvp: number;
  rankWins: number;
  rankRally: number;
}

function finished(match: ApiInternalMatch) {
  return match.status === "SELESAI" && match.score1 !== null && match.score2 !== null;
}

function assignRanks<T>(rows: T[], score: (row: T) => number, setRank: (row: T, rank: number) => void) {
  let prev = Number.NaN;
  let prevRank = 0;
  rows.forEach((row, i) => {
    const value = score(row);
    if (value !== prev) {
      prev = value;
      prevRank = i + 1;
    }
    setRank(row, prevRank);
  });
}

/** Urutan: Poin Liga -> Total Skor -> Selisih Skor. Hanya match SELESAI. */
export function computeStandings(
  teams: ApiInternalTeam[],
  matches: ApiInternalMatch[],
  winPoints: number,
  lossPoints: number
): StandingRow[] {
  const rows: StandingRow[] = teams.map((team) => ({
    teamId: team.id,
    team: team.name,
    played: 0,
    won: 0,
    lost: 0,
    points: 0,
    scored: 0,
    conceded: 0,
    diff: 0,
    rank: 0,
  }));
  const byId = new Map(rows.map((row) => [row.teamId, row]));

  for (const match of matches) {
    if (!finished(match)) continue;
    const one = match.team1Id ? byId.get(match.team1Id) : undefined;
    const two = match.team2Id ? byId.get(match.team2Id) : undefined;
    const s1 = match.score1 ?? 0;
    const s2 = match.score2 ?? 0;
    if (one) {
      one.played++;
      one.scored += s1;
      one.conceded += s2;
      if (match.winnerTeam === 1) {
        one.won++;
        one.points += winPoints;
      } else {
        one.lost++;
        one.points += lossPoints;
      }
    }
    if (two) {
      two.played++;
      two.scored += s2;
      two.conceded += s1;
      if (match.winnerTeam === 2) {
        two.won++;
        two.points += winPoints;
      } else {
        two.lost++;
        two.points += lossPoints;
      }
    }
  }

  rows.forEach((row) => { row.diff = row.scored - row.conceded; });
  rows.sort((a, b) =>
    b.points - a.points ||
    b.scored - a.scored ||
    b.diff - a.diff ||
    a.team.localeCompare(b.team)
  );
  assignRanks(rows, (row) => row.points, (row, rank) => { row.rank = rank; });
  return rows;
}

/**
 * Poin rally pasangan dicatat penuh untuk kedua pemain.
 * MVP = 70% win rate + 30% indeks rally terhadap rally tertinggi.
 */
export function computePlayerStats(
  players: ApiInternalPlayer[],
  teams: ApiInternalTeam[],
  matches: ApiInternalMatch[],
  winPoints: number
): PlayerStatRow[] {
  const teamName = new Map(teams.map((team) => [team.id, team.name]));
  const rows: PlayerStatRow[] = players.map((player) => ({
    playerId: player.id,
    name: player.name,
    teamId: player.teamId || "",
    team: player.teamId ? teamName.get(player.teamId) || "-" : "Belum diatur",
    class: player.class,
    gender: player.gender,
    played: 0,
    won: 0,
    lost: 0,
    winRate: 0,
    rally: 0,
    leaguePoints: 0,
    mvp: 0,
    rankMvp: 0,
    rankWins: 0,
    rankRally: 0,
  }));
  const byId = new Map(rows.map((row) => [row.playerId, row]));

  for (const match of matches) {
    if (!finished(match)) continue;
    const side1 = [match.p1aId, match.p1bId].filter(Boolean) as string[];
    const side2 = [match.p2aId, match.p2bId].filter(Boolean) as string[];
    const s1 = match.score1 ?? 0;
    const s2 = match.score2 ?? 0;
    side1.forEach((id) => {
      const row = byId.get(id);
      if (!row) return;
      row.played++;
      row.rally += s1;
      if (match.winnerTeam === 1) { row.won++; row.leaguePoints += winPoints; } else row.lost++;
    });
    side2.forEach((id) => {
      const row = byId.get(id);
      if (!row) return;
      row.played++;
      row.rally += s2;
      if (match.winnerTeam === 2) { row.won++; row.leaguePoints += winPoints; } else row.lost++;
    });
  }

  rows.forEach((row) => { row.winRate = row.played ? row.won / row.played : 0; });
  const maxRally = Math.max(1, ...rows.map((row) => row.rally));
  rows.forEach((row) => {
    row.mvp = row.played ? 0.7 * row.winRate + 0.3 * (row.rally / maxRally) : 0;
  });

  const byMvp = [...rows].sort((a, b) => b.mvp - a.mvp || b.winRate - a.winRate || b.rally - a.rally);
  const byWins = [...rows].sort((a, b) => b.won - a.won || b.winRate - a.winRate);
  const byRally = [...rows].sort((a, b) => b.rally - a.rally);
  assignRanks(byMvp, (row) => row.mvp, (row, rank) => { byId.get(row.playerId)!.rankMvp = rank; });
  assignRanks(byWins, (row) => row.won, (row, rank) => { byId.get(row.playerId)!.rankWins = rank; });
  assignRanks(byRally, (row) => row.rally, (row, rank) => { byId.get(row.playerId)!.rankRally = rank; });

  return rows.sort((a, b) => a.rankMvp - b.rankMvp || a.name.localeCompare(b.name));
}

/** Kuota dari Aturan Excel: D=2, E=2, F=3, G=3 per tim; 5 cowok + 5 cewek per tim. */
export const CLASS_QUOTA: Record<string, number> = { D: 2, E: 2, F: 3, G: 3 };
export const GENDER_QUOTA: Record<string, number> = { L: 5, P: 5 };

export function teamProgress(players: ApiInternalPlayer[], teamId: string) {
  const list = players.filter((p) => p.teamId === teamId);
  const byClass: Record<string, number> = {};
  const byGender: Record<string, number> = { L: 0, P: 0 };
  list.forEach((p) => {
    byClass[p.class] = (byClass[p.class] || 0) + 1;
    byGender[p.gender] = (byGender[p.gender] || 0) + 1;
  });
  return { total: list.length, byClass, byGender };
}
