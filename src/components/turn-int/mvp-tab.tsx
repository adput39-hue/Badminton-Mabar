"use client";

import { useMemo, useState } from "react";
import { computePlayerStats } from "@/lib/internal-stats";
import type { TurnIntTabProps } from "./types";
import { Crown, Search } from "lucide-react";

export function MvpTab({ detail }: TurnIntTabProps) {
  const { tournament, teams, players, matches } = detail;
  const [search, setSearch] = useState("");
  const rows = useMemo(
    () => computePlayerStats(players, teams, matches, tournament.winPoints),
    [players, teams, matches, tournament.winPoints]
  );
  const visible = rows.filter((r) => !search.trim() || r.name.toLowerCase().includes(search.toLowerCase()));
  const top = rows[0];

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">MVP Pemain</h2>
          <p className="text-xs text-gray-500">Skor = 70% win rate + 30% indeks poin rally terhadap rally tertinggi.</p>
        </div>
        <div className="relative">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
          <input
            className="rounded-lg border border-gray-300 pl-9 pr-3 py-2 text-sm"
            placeholder="Cari pemain"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {top && top.mvp > 0 && (
        <div className="mb-4 flex items-center gap-3 rounded-xl bg-gradient-to-r from-amber-50 to-white p-4">
          <Crown className="h-8 w-8 text-amber-500" />
          <div>
            <div className="text-xs text-amber-600">MVP sementara</div>
            <div className="text-lg font-bold">{top.name} <span className="text-sm font-normal text-gray-500">· {top.team} · Class {top.class}</span></div>
          </div>
          <div className="ml-auto text-2xl font-bold text-amber-600">{Math.round(top.mvp * 100)}</div>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-gray-200 text-left text-xs uppercase text-gray-500">
            <tr>
              <th className="py-2">#</th><th>Nama</th><th>Tim</th><th>Class</th><th>Main</th>
              <th>Menang</th><th>Win Rate</th><th>Poin Rally</th><th>Poin Liga</th><th>MVP</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row.playerId} className="border-b border-gray-100 last:border-0">
                <td className="py-2 font-bold text-[var(--color-primary)]">{row.rankMvp || "-"}</td>
                <td className="font-medium">{row.name}</td>
                <td>{row.team}</td>
                <td>{row.class}</td>
                <td>{row.played}</td>
                <td>{row.won}</td>
                <td>{Math.round(row.winRate * 100)}%</td>
                <td>{row.rally}</td>
                <td>{row.leaguePoints}</td>
                <td className="font-semibold">{row.mvp > 0 ? Math.round(row.mvp * 100) : 0}</td>
              </tr>
            ))}
            {visible.length === 0 && <tr><td colSpan={10} className="py-8 text-center text-gray-400">Belum ada data pemain.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
