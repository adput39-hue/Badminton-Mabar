"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { listenAllLiveScores } from "@/lib/firebase";
import type { TurnIntTabProps } from "./types";
import { Search, Play, CheckCircle } from "lucide-react";

function statusClass(status: string) {
  if (status === "SELESAI") return "bg-green-100";
  if (status === "BELUM LENGKAP") return "bg-gray-100";
  return "bg-amber-100";
}

/** Daftar pertandingan ringkas per ronde, dengan jalan pintas ke Match Controller wasit. */
export function ListTab({ detail }: TurnIntTabProps) {
  const { tournament, teams, players, matches } = detail;
  const [liveScores, setLiveScores] = useState<Record<string, Record<string, unknown>>>({});
  useEffect(() => {
    const unsub = listenAllLiveScores(setLiveScores);
    return () => { unsub?.(); };
  }, []);

  const [filterRound, setFilterRound] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [search, setSearch] = useState("");

  const teamName = useMemo(() => new Map(teams.map((t) => [t.id, t.name])), [teams]);
  const playerName = useMemo(() => new Map(players.map((p) => [p.id, p.name])), [players]);

  const matchNumber = useMemo(() => {
    const map = new Map<string, number>();
    [...matches].sort((a, b) => a.round - b.round || a.court - b.court).forEach((m, i) => map.set(m.id, i + 1));
    return map;
  }, [matches]);
  const rounds = useMemo(() => [...new Set(matches.map((m) => m.round))].sort((a, b) => a - b), [matches]);
  const statuses = useMemo(() => [...new Set(matches.map((m) => m.status))], [matches]);
  const done = matches.filter((m) => m.status === "SELESAI").length;

  const filtered = matches.filter((m) => {
    if (filterRound !== "all" && m.round !== Number(filterRound)) return false;
    if (filterStatus !== "all" && m.status !== filterStatus) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const hay = [
        teamName.get(m.team1Id || "") || "",
        teamName.get(m.team2Id || "") || "",
        playerName.get(m.p1aId || "") || "",
        playerName.get(m.p1bId || "") || "",
        playerName.get(m.p2aId || "") || "",
        playerName.get(m.p2bId || "") || "",
        m.category1 || "",
      ].join(" ").toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const byRound = useMemo(() => {
    const map = new Map<number, typeof filtered>();
    filtered.forEach((m) => {
      const list = map.get(m.round) || [];
      list.push(m);
      map.set(m.round, list);
    });
    return [...map.entries()].sort((a, b) => a[0] - b[0]);
  }, [filtered]);

  const sideText = (teamId: string | null, a: string | null, b: string | null) =>
    `${teamName.get(teamId || "") || "-"} — ${[a, b].map((id) => playerName.get(id || "") || "-").join(" & ")}`;

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">List Pertandingan</h2>
          <p className="text-xs text-gray-500">
            {matches.length} pertandingan • <span className="font-semibold text-green-600">{done} selesai</span> • {matches.length - done} belum selesai
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
            <input
              className="rounded-lg border border-gray-300 pl-9 pr-3 py-2 text-sm"
              placeholder="Cari tim / pemain"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select className="rounded-lg border border-gray-300 px-3 py-2 text-sm" value={filterRound} onChange={(e) => setFilterRound(e.target.value)}>
            <option value="all">Semua ronde</option>
            {rounds.map((r) => <option key={r} value={r}>Ronde {r}</option>)}
          </select>
          <select className="rounded-lg border border-gray-300 px-3 py-2 text-sm" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
            <option value="all">Semua status</option>
            {statuses.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      </div>

      {byRound.length === 0 ? (
        <div className="py-10 text-center text-sm text-gray-400">
          {matches.length === 0
            ? "Belum ada pertandingan. Generate jadwal dulu di tab Pertandingan."
            : "Tidak ada pertandingan yang cocok dengan filter."}
        </div>
      ) : (
        <div className="space-y-5">
          {byRound.map(([round, list]) => {
            const roundDone = list.filter((m) => m.status === "SELESAI").length;
            return (
              <div key={round}>
                <div className="mb-2 flex items-center gap-2">
                  <h3 className="text-sm font-bold text-[var(--color-primary)]">Ronde {round}</h3>
                  <span className="rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-600">{roundDone}/{list.length} selesai</span>
                </div>
                <div className="divide-y divide-gray-100 rounded-xl border border-gray-100">
                  {[...list].sort((a, b) => a.court - b.court).map((m) => {
                    const live = liveScores[m.id];
                    const liveS1 = typeof live?.scoreTeam1 === "number" ? live.scoreTeam1 : null;
                    const liveS2 = typeof live?.scoreTeam2 === "number" ? live.scoreTeam2 : null;
                    const showS1 = liveS1 ?? m.score1;
                    const showS2 = liveS2 ?? m.score2;
                    const isLive = live?.status === "live";
                    return (
                    <div key={m.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-sm font-bold text-gray-800">
                      <span className="w-7 shrink-0 text-center">{matchNumber.get(m.id)}</span>
                      <span className="w-16 shrink-0 rounded bg-gray-100 px-2 py-1 text-center">
                        Court {m.court}
                      </span>
                      <span className="rounded bg-[var(--color-primary)]/10 px-2 py-1">
                        {m.category1 || "-"}
                      </span>
                      <div className="min-w-52 flex-1">
                        <div>{sideText(m.team1Id, m.p1aId, m.p1bId)}</div>
                        <div>vs {sideText(m.team2Id, m.p2aId, m.p2bId)}</div>
                      </div>
                      <span className="w-20 text-center">
                        {showS1 !== null && showS2 !== null ? `${showS1} – ${showS2}` : "–"}
                      </span>
                      {isLive && (
                        <span className="inline-flex animate-pulse items-center gap-1 rounded bg-red-100 px-2 py-1">LIVE</span>
                      )}
                      <span className={`inline-flex items-center gap-1 rounded px-2 py-1 ${statusClass(m.status)}`}>
                        {m.status === "SELESAI" && <CheckCircle className="h-4 w-4" />}
                        {m.status}
                      </span>
                      <Link
                        href={`/sparing/match?mode=turn-int&tournamentId=${tournament.id}&matchId=${m.id}`}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 hover:bg-gray-100"
                      >
                        <Play className="h-4 w-4" />
                        {m.status === "SELESAI" ? "Ubah Skor" : "Input Skor"}
                      </Link>
                    </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
