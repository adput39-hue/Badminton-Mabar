"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api-store";
import type { ApiInternalDetail, ApiInternalTournament } from "@/lib/api-types";
import { computeStandings } from "@/lib/internal-stats";
import { todayDateOnly } from "@/lib/utils";
import { LoadingSpinner } from "@/components/loading-spinner";
import { LoadingOverlay } from "@/components/turn-int/loading-overlay";
import { RefreshCw, Trophy, CheckCircle, AlertCircle } from "lucide-react";

function statusClass(status: string) {
  if (status === "SELESAI") return "bg-green-100 text-green-700";
  if (status === "BELUM LENGKAP") return "bg-gray-100 text-gray-600";
  return "bg-amber-100 text-amber-700";
}

/**
 * Live Score Turn Int (di dalam /scoreboard-live?mode=turn-int).
 * Tidak realtime: data dimuat saat dibuka, saat tab kembali terlihat,
 * dan lewat tombol Refresh — skor tampil setelah wasit menyimpannya
 * dari Match Controller.
 */
export function TurnIntScoreboardPanel({ initialId }: { initialId: string }) {
  const [events, setEvents] = useState<ApiInternalTournament[]>([]);
  const [eventId, setEventId] = useState(initialId);
  const [selectedDate, setSelectedDate] = useState(todayDateOnly);
  const [detail, setDetail] = useState<ApiInternalDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const fetchDetail = useCallback(async (id: string, isRefresh = false) => {
    if (!id) return;
    if (isRefresh) setRefreshing(true);
    try {
      const data = await apiFetch<ApiInternalDetail>(`/api/internal/${id}`);
      setDetail(data);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRefreshing(false);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = await apiFetch<ApiInternalTournament[]>("/api/internal");
        if (cancelled) return;
        setEvents(list);
        const today = todayDateOnly();
        if (initialId) {
          const found = list.find((e) => e.id === initialId);
          if (found) {
            setSelectedDate(found.eventDate || today);
            setEventId(found.id);
            return;
          }
          setEventId(initialId);
        } else {
          const firstToday = list.find((e) => (e.eventDate || today) === today);
          setEventId(firstToday?.id || "");
        }
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredEvents = useMemo(
    () => events.filter((e) => (e.eventDate || todayDateOnly()) === selectedDate),
    [events, selectedDate]
  );

  useEffect(() => {
    if (!events.length) return;
    if (!filteredEvents.some((e) => e.id === eventId)) {
      setEventId(filteredEvents[0]?.id || "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, selectedDate]);

  useEffect(() => {
    if (eventId) void fetchDetail(eventId);
    else { setDetail(null); setLoading(false); }
  }, [eventId, fetchDetail]);

  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === "visible" && eventId) void fetchDetail(eventId);
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [eventId, fetchDetail]);

  const standings = useMemo(() => {
    if (!detail) return [];
    return computeStandings(detail.teams, detail.matches, detail.tournament.winPoints, detail.tournament.lossPoints);
  }, [detail]);

  const matchNumbers = useMemo(() => {
    const map = new Map<string, number>();
    [...(detail?.matches || [])].sort((a, b) => a.round - b.round || a.court - b.court).forEach((m, i) => map.set(m.id, i + 1));
    return map;
  }, [detail]);

  const teamName = (id: string | null) => detail?.teams.find((t) => t.id === id)?.name || "-";
  const playerName = (id: string | null) => detail?.players.find((p) => p.id === id)?.name || "-";

  if (loading && !detail) {
    return <div className="flex min-h-screen items-center justify-center"><LoadingSpinner /></div>;
  }

  const champion = standings[0];

  return (
    <div className="min-h-screen bg-[var(--color-bg)]">
      <LoadingOverlay show={refreshing} text="Memuat ulang data..." />
      <div className="relative overflow-hidden bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-primary-hover)] pb-5 pt-4">
        <div className="relative mx-auto max-w-6xl px-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold text-white sm:text-2xl">
                {detail?.tournament.name || "Live Score — Turn Int"}
              </h1>
              <p className="mt-1 text-sm font-medium text-white/70">
                {detail ? `${detail.tournament.eventDate || "-"} • Target ${detail.tournament.targetScore} poin • ${detail.matches.filter((m) => m.status === "SELESAI").length}/${detail.matches.length} selesai` : "Turnamen internal"}
              </p>
            </div>
            <button
              onClick={() => eventId && void fetchDetail(eventId, true)}
              disabled={refreshing}
              title="Refresh data"
              className="flex shrink-0 items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold text-white shadow-sm backdrop-blur-sm transition-colors hover:bg-white/25 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </div>
      </div>

      <div className="relative mx-auto max-w-6xl space-y-4 px-4 py-4 sm:py-6">
        {error && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>
        )}

        <div className="grid gap-2 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:grid-cols-2">
          <label className="text-sm">
            <span className="mb-1 block font-medium">Tanggal</span>
            <input
              type="date"
              className="w-full rounded-lg border border-gray-300 px-3 py-2"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Turnamen Internal</span>
            <select
              className="w-full rounded-lg border border-gray-300 px-3 py-2"
              value={eventId}
              onChange={(e) => setEventId(e.target.value)}
            >
              {filteredEvents.length === 0 && <option value="">Tidak ada turnamen di tanggal ini</option>}
              {filteredEvents.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          </label>
        </div>

        {!detail ? (
          <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-10 text-center text-sm text-gray-400">
            {events.length && filteredEvents.length === 0
              ? "Tidak ada turnamen internal pada tanggal ini."
              : "Belum ada pertandingan."}
          </div>
        ) : (
          <>
            <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold uppercase tracking-wider text-gray-500">Klasemen Tim</h2>
                {champion && champion.points > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-3 py-1.5 text-sm font-semibold text-amber-700">
                    <Trophy className="h-4 w-4" /> Sementara: {champion.team}
                  </span>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b border-gray-200 text-left text-xs uppercase text-gray-500">
                    <tr>
                      <th className="py-2 pr-2">#</th><th className="pr-2">Tim</th><th className="pr-2">Main</th>
                      <th className="pr-2">Menang</th><th className="pr-2">Kalah</th><th className="pr-2">Poin</th>
                      <th className="pr-2">Skor</th><th>Selisih</th>
                    </tr>
                  </thead>
                  <tbody>
                    {standings.map((row) => (
                      <tr key={row.teamId} className="border-b border-gray-100 last:border-0">
                        <td className="py-2 pr-2 font-bold text-[var(--color-primary)]">{row.rank}</td>
                        <td className="py-2 pr-2 font-medium">{row.team}</td>
                        <td className="py-2 pr-2">{row.played}</td>
                        <td className="py-2 pr-2">{row.won}</td>
                        <td className="py-2 pr-2">{row.lost}</td>
                        <td className="py-2 pr-2 font-semibold">{row.points}</td>
                        <td className="py-2 pr-2">{row.scored}</td>
                        <td className={`py-2 ${row.diff > 0 ? "text-green-600" : row.diff < 0 ? "text-red-500" : ""}`}>{row.diff > 0 ? "+" : ""}{row.diff}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {Array.from({ length: detail.tournament.courtCount }, (_, i) => i + 1).map((court) => {
              const list = detail.matches.filter((m) => m.court === court).sort((a, b) => a.round - b.round || a.court - b.court);
              if (!list.length) return null;
              const doneCount = list.filter((m) => m.status === "SELESAI").length;
              return (
                <div key={court} className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
                  <div className="mb-3 flex items-center gap-2">
                    <h2 className="text-sm font-bold uppercase tracking-wider text-gray-500">Court {court}</h2>
                    <span className="rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-600">{doneCount}/{list.length} selesai</span>
                  </div>
                  <div className="divide-y divide-gray-100">
                    {list.map((m) => (
                      <div key={m.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm font-bold text-gray-800">
                        <span className="w-7 shrink-0 text-center">{matchNumbers.get(m.id)}</span>
                        <span className="rounded bg-gray-100 px-2 py-1 text-xs">R{m.round}</span>
                        <span className="rounded bg-[var(--color-primary)]/10 px-2 py-1 text-xs">{m.category1 || "-"}</span>
                        <div className="min-w-44 flex-1">
                          <div>{teamName(m.team1Id)} — {playerName(m.p1aId)} & {playerName(m.p1bId)}</div>
                          <div>vs {teamName(m.team2Id)} — {playerName(m.p2aId)} & {playerName(m.p2bId)}</div>
                        </div>
                        <span className="w-16 text-center">
                          {m.status === "SELESAI" && m.score1 !== null && m.score2 !== null ? `${m.score1} – ${m.score2}` : "–"}
                        </span>
                        <span className={`inline-flex items-center gap-1 rounded px-2 py-1 ${statusClass(m.status)}`}>
                          {m.status === "SELESAI" ? <CheckCircle className="h-3.5 w-3.5" /> : <AlertCircle className="h-3.5 w-3.5" />}
                          {m.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}

            <p className="text-center text-xs text-gray-400">
              Skor tampil setelah wasit menyelesaikan pertandingan dari Match Controller. Halaman ini memuat ulang dari database saat tab terlihat atau tombol Refresh ditekan.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
