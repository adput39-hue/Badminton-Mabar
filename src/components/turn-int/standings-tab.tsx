"use client";

import { useMemo } from "react";
import { computeStandings } from "@/lib/internal-stats";
import type { TurnIntTabProps } from "./types";
import { Trophy } from "lucide-react";

export function StandingsTab({ detail }: TurnIntTabProps) {
  const { tournament, teams, matches } = detail;
  const rows = useMemo(
    () => computeStandings(teams, matches, tournament.winPoints, tournament.lossPoints),
    [teams, matches, tournament.winPoints, tournament.lossPoints]
  );
  const champion = rows[0];

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Klasemen Tim</h2>
          <p className="text-xs text-gray-500">Urutan: Poin Liga → Total Skor → Selisih Skor. Hanya match SELESAI.</p>
        </div>
        {champion && champion.points > 0 && (
          <div className="flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-700">
            <Trophy className="h-4 w-4" /> Juara sementara: {champion.team}
          </div>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-gray-200 text-left text-xs uppercase text-gray-500">
            <tr>
              <th className="py-2">#</th><th>Tim</th><th>Main</th><th>Menang</th><th>Kalah</th>
              <th>Poin</th><th>Skor Diperoleh</th><th>Skor Lawan</th><th>Selisih</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.teamId} className="border-b border-gray-100 last:border-0">
                <td className="py-2 font-bold text-[var(--color-primary)]">{row.rank}</td>
                <td className="font-medium">{row.team}</td>
                <td>{row.played}</td>
                <td>{row.won}</td>
                <td>{row.lost}</td>
                <td className="font-semibold">{row.points}</td>
                <td>{row.scored}</td>
                <td>{row.conceded}</td>
                <td className={row.diff > 0 ? "text-green-600" : row.diff < 0 ? "text-red-500" : ""}>
                  {row.diff > 0 ? "+" : ""}{row.diff}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
