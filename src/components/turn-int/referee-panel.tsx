"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "@/lib/api-store";
import { todayDateOnly } from "@/lib/utils";
import { writeLiveScore, readLiveScore } from "@/lib/firebase";
import type { ApiInternalDetail, ApiInternalMatch, ApiInternalTournament } from "@/lib/api-types";
import { LoadingSpinner } from "@/components/loading-spinner";
import { ArrowLeft, Loader2, AlertCircle, CheckCircle, Clock } from "lucide-react";

function statusClass(status: string) {
  if (status === "SELESAI") return "bg-green-100 text-green-700";
  if (status === "BELUM LENGKAP") return "bg-gray-100 text-gray-600";
  return "bg-amber-100 text-amber-700";
}

function fmtDuration(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

type LivePayload = {
  m: ApiInternalMatch;
  sc1: number;
  sc2: number;
  scorer: 1 | 2 | null;
  swapped: boolean;
  status: string;
  winner: number | null;
};

function liveTimeMs(v: unknown): number | null {
  if (!v || typeof v !== "object") return null;
  const o = v as { toDate?: unknown; seconds?: unknown };
  if (typeof o.toDate === "function") {
    try { return (o.toDate as () => Date)().getTime(); } catch { return null; }
  }
  if (typeof o.seconds === "number") return o.seconds * 1000;
  return null;
}

/**
 * Panel wasit Turn Int di dalam Match Controller (?mode=turn-int).
 * Pengalaman seperti controller asli: tombol +/−, indikator serve, timer,
 * popup konfirmasi selesai. Skor yang disimpan langsung masuk ke Turn Int.
 */
export function TurnIntRefereePanel({ tournamentId: initialTournamentId, matchId: initialMatchId }: {
  tournamentId: string;
  matchId: string;
}) {
  const [events, setEvents] = useState<ApiInternalTournament[]>([]);
  const [eventId, setEventId] = useState(initialTournamentId);
  const [detail, setDetail] = useState<ApiInternalDetail | null>(null);
  const [matchId, setMatchId] = useState(initialMatchId);
  const [s1, setS1] = useState(0);
  const [s2, setS2] = useState(0);
  const [lastScorer, setLastScorer] = useState<1 | 2 | null>(null);
  const [isSwapped, setIsSwapped] = useState(false);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [showConfirm, setShowConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [view, setView] = useState<"select" | "score">(initialMatchId ? "score" : "select");
  const [selectedCourt, setSelectedCourt] = useState<number | null>(null);
  const [selectedDate, setSelectedDate] = useState(todayDateOnly);
  const dirtyRef = useRef(false);
  const flushRef = useRef<() => void>(() => {});
  const lastPushRef = useRef(0);
  const pendingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingLiveRef = useRef<LivePayload | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = await apiFetch<ApiInternalTournament[]>("/api/internal");
        if (cancelled) return;
        setEvents(list);
        const today = todayDateOnly();
        if (initialTournamentId) {
          const found = list.find((e) => e.id === initialTournamentId);
          if (found) {
            setSelectedDate(found.eventDate || today);
            setEventId(found.id);
          }
        } else {
          const firstToday = list.find((e) => (e.eventDate || today) === today);
          setEventId(firstToday?.id || "");
        }
      } catch (e) {
        if (!cancelled) setMessage({ kind: "error", text: "Gagal memuat turnamen: " + (e as Error).message });
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!eventId) { setDetail(null); return; }
    let cancelled = false;
    (async () => {
      try {
        const data = await apiFetch<ApiInternalDetail>(`/api/internal/${eventId}`);
        if (cancelled) return;
        setDetail(data);
        const found = data.matches.find((m) => m.id === matchId);
        if (found) {
          setSelectedCourt(found.court);
          if (initialMatchId) setView("score");
        } else {
          setMatchId("");
        }
      } catch (e) {
        if (!cancelled) setMessage({ kind: "error", text: "Gagal memuat pertandingan: " + (e as Error).message });
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId]);

  const filteredEvents = useMemo(
    () => events.filter((e) => (e.eventDate || todayDateOnly()) === selectedDate),
    [events, selectedDate]
  );

  // Saat tanggal/turnamen berubah, pastikan event terpilih termasuk hasil filter
  useEffect(() => {
    if (view !== "select" || !events.length) return;
    const visible = filteredEvents;
    if (!visible.some((e) => e.id === eventId)) {
      setEventId(visible[0]?.id || "");
      setMatchId("");
      setSelectedCourt(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, selectedDate, view]);

  const match = detail?.matches.find((m) => m.id === matchId) ?? detail?.matches[0] ?? null;
  const target = detail?.tournament.targetScore ?? 30;
  const teamName = (id: string | null | undefined) => detail?.teams.find((t) => t.id === id)?.name || "-";
  const playerName = (id: string | null | undefined) => detail?.players.find((p) => p.id === id)?.name || "-";
  const playerClass = (id: string | null | undefined) => detail?.players.find((p) => p.id === id)?.class || "-";

  // Sinkronkan skor lokal setiap ganti pertandingan.
  // Skor awal dari database; bila ada cadangan Firebase yang lebih baru
  // (tab sebelumnya tertutup mendadak), pulihkan dari cadangan itu.
  useEffect(() => {
    if (!match) return;
    let cancelled = false;
    const baseS1 = match.score1 ?? 0;
    const baseS2 = match.score2 ?? 0;
    setS1(baseS1);
    setS2(baseS2);
    setLastScorer(null);
    setIsSwapped(false);
    setShowConfirm(false);
    setMessage(null);
    dirtyRef.current = false;
    setStartedAt(baseS1 > 0 || baseS2 > 0 ? new Date(match.updatedAt).getTime() : null);

    if (matchId && matchId === match.id && match.status !== "SELESAI") {
      readLiveScore(match.id)
        .then((doc) => {
          if (cancelled || !doc) return;
          const ls1 = doc.scoreTeam1;
          const ls2 = doc.scoreTeam2;
          if (typeof ls1 !== "number" || typeof ls2 !== "number") return;
          if (ls1 === baseS1 && ls2 === baseS2) return;
          const liveMs = liveTimeMs(doc.updatedAt);
          const dbMs = new Date(match.updatedAt).getTime();
          if (liveMs !== null && liveMs < dbMs) return;
          setS1(ls1);
          setS2(ls2);
          if (doc.lastScorer === 1 || doc.lastScorer === 2) setLastScorer(doc.lastScorer);
          if (typeof doc.isSwapped === "boolean") setIsSwapped(doc.isSwapped);
          dirtyRef.current = true;
          setStartedAt((prev) => prev ?? (liveMs ?? Date.now()));
        })
        .catch(() => {});
    }
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId]);

  useEffect(() => {
    if (!startedAt) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [startedAt]);

  function buildPayload(m: ApiInternalMatch, sc1: number, sc2: number): Record<string, unknown> {
    return {
      round: m.round,
      court: m.court,
      team1Id: m.team1Id || "",
      team2Id: m.team2Id || "",
      p1aId: m.p1aId || "",
      p1bId: m.p1bId || "",
      p2aId: m.p2aId || "",
      p2bId: m.p2bId || "",
      category1: m.category1 || "",
      category2: m.category2 || "",
      score1: sc1,
      score2: sc2,
      note: m.note || "",
    };
  }

  // Cadangan Firebase: skor berjalan disimpan sebagai jaga-jaga saja.
  // Live Score tetap membaca hasil akhir dari database Supabase.
  function pushLiveNow(p: LivePayload) {
    lastPushRef.current = Date.now();
    if (pendingTimerRef.current) {
      clearTimeout(pendingTimerRef.current);
      pendingTimerRef.current = null;
      pendingLiveRef.current = null;
    }
    writeLiveScore(p.m.id, {
      courtNumber: p.m.court,
      scoreTeam1: p.sc1,
      scoreTeam2: p.sc2,
      status: p.status,
      winnerTeam: p.winner,
      lastScorer: p.scorer,
      isSwapped: p.swapped,
    });
  }

  function schedulePushLive(p: LivePayload) {
    pendingLiveRef.current = p;
    const wait = 500 - (Date.now() - lastPushRef.current);
    if (wait <= 0) {
      pushLiveNow(p);
    } else if (!pendingTimerRef.current) {
      pendingTimerRef.current = setTimeout(() => {
        pendingTimerRef.current = null;
        const pend = pendingLiveRef.current;
        pendingLiveRef.current = null;
        if (pend) pushLiveNow(pend);
      }, wait);
    }
  }

  // Flush skor lokal ke server saat tab ditutup/di-background (seperti controller asli)
  useEffect(() => {
    flushRef.current = () => {
      if (!dirtyRef.current || !detail || !match) return;
      pushLiveNow({ m: match, sc1: s1, sc2: s2, scorer: lastScorer, swapped: isSwapped, status: won ? "completed" : "live", winner: won ? (s1 > s2 ? 1 : 2) : null });
      dirtyRef.current = false;
      const pbId = (() => { try { return JSON.parse(localStorage.getItem("user") || "{}").pbId || ""; } catch { return ""; } })();
      fetch(`/api/internal/${detail.tournament.id}/matches/${match.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", "x-pb-id": pbId },
        body: JSON.stringify(buildPayload(match, s1, s2)),
        keepalive: true,
      }).catch(() => {});
    };
  });

  useEffect(() => {
    const flush = () => flushRef.current();
    const onVis = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  const won = s1 >= target || s2 >= target;
  const serveTeam: 1 | 2 | null = lastScorer ?? (s1 > s2 ? 1 : s2 > s1 ? 2 : null);

  function addScore(team: 1 | 2) {
    if (won || !match) return;
    dirtyRef.current = true;
    if (startedAt === null) setStartedAt(Date.now());
    setLastScorer(team);
    const ns1 = team === 1 ? Math.min(target, s1 + 1) : s1;
    const ns2 = team === 2 ? Math.min(target, s2 + 1) : s2;
    setS1(ns1);
    setS2(ns2);
    const finished = ns1 >= target || ns2 >= target;
    schedulePushLive({ m: match, sc1: ns1, sc2: ns2, scorer: team, swapped: isSwapped, status: finished ? "completed" : "live", winner: finished ? (ns1 > ns2 ? 1 : 2) : null });
  }

  function subtractScore(team: 1 | 2) {
    if (!match) return;
    dirtyRef.current = true;
    const ns1 = team === 1 ? Math.max(0, s1 - 1) : s1;
    const ns2 = team === 2 ? Math.max(0, s2 - 1) : s2;
    setS1(ns1);
    setS2(ns2);
    schedulePushLive({ m: match, sc1: ns1, sc2: ns2, scorer: lastScorer, swapped: isSwapped, status: "live", winner: null });
  }

  function swapTeams() {
    const next = !isSwapped;
    setIsSwapped(next);
    if (match) {
      schedulePushLive({ m: match, sc1: s1, sc2: s2, scorer: lastScorer, swapped: next, status: won ? "completed" : "live", winner: won ? (s1 > s2 ? 1 : 2) : null });
    }
  }

  async function finishMatch() {
    if (!detail || !match) return;
    setSaving(true);
    setMessage(null);
    try {
      const updated = await apiFetch<ApiInternalMatch>(`/api/internal/${detail.tournament.id}/matches/${match.id}`, {
        method: "PUT",
        body: JSON.stringify(buildPayload(match, s1, s2)),
      });
      dirtyRef.current = false;
      setDetail((prev) => (prev ? { ...prev, matches: prev.matches.map((m) => (m.id === updated.id ? updated : m)) } : prev));
      pushLiveNow({ m: match, sc1: updated.score1 ?? s1, sc2: updated.score2 ?? s2, scorer: lastScorer, swapped: isSwapped, status: updated.status === "SELESAI" ? "completed" : "live", winner: updated.winnerTeam });
      if (updated.status === "SELESAI") {
        setSelectedCourt(match.court);
        setView("select");
      }
      setMessage({
        kind: updated.status === "SELESAI" ? "success" : "error",
        text: updated.status === "SELESAI"
          ? `Skor tersimpan. Pertandingan SELESAI — ${teamName(updated.team1Id)} ${updated.score1}–${updated.score2} ${teamName(updated.team2Id)}.`
          : `Skor tersimpan dengan status ${updated.status}. Pemenang harus tepat ${target} poin, periksa kembali.`,
      });
    } catch (e) {
      setMessage({ kind: "error", text: "Gagal menyimpan skor: " + (e as Error).message });
    } finally {
      setSaving(false);
      setShowConfirm(false);
    }
  }

  const matchNumbers = useMemo(() => {
    const map = new Map<string, number>();
    [...(detail?.matches || [])].sort((a, b) => a.round - b.round || a.court - b.court).forEach((m, i) => map.set(m.id, i + 1));
    return map;
  }, [detail]);

  if (loading && !detail) {
    return <div className="flex min-h-screen items-center justify-center"><LoadingSpinner /></div>;
  }

  const isEditing = match?.status === "SELESAI";
  const displayS1 = isSwapped ? s2 : s1;
  const displayS2 = isSwapped ? s1 : s2;
  const leftTeam = isSwapped ? match?.team2Id : match?.team1Id;
  const rightTeam = isSwapped ? match?.team1Id : match?.team2Id;
  const leftPlayers = isSwapped ? [match?.p2aId, match?.p2bId] : [match?.p1aId, match?.p1bId];
  const rightPlayers = isSwapped ? [match?.p1aId, match?.p1bId] : [match?.p2aId, match?.p2bId];
  const leftServe = isSwapped ? serveTeam === 2 : serveTeam === 1;
  const rightServe = isSwapped ? serveTeam === 1 : serveTeam === 2;

  const courtMatches = detail && selectedCourt !== null
    ? [...detail.matches].filter((m) => m.court === selectedCourt).sort((a, b) => a.round - b.round || a.court - b.court)
    : [];

  function openMatch(m: ApiInternalMatch) {
    setMatchId(m.id);
    setSelectedCourt(m.court);
    setView("score");
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  }

  function backToCourtList() {
    if (match) setSelectedCourt(match.court);
    setView("select");
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  }

  return (
    <div className="relative min-h-screen bg-[var(--color-bg)]">
      <div className="relative overflow-hidden bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-primary-hover)] pb-4 pt-4">
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -top-16 -left-16 h-48 w-48 rounded-full bg-white/10 blur-3xl" />
          <div className="absolute -bottom-10 -right-10 h-40 w-40 rounded-full bg-white/5 blur-2xl" />
        </div>
        <div className="relative mx-auto max-w-3xl px-4">
          <button
            type="button"
            onClick={() => {
              if (window.history.length > 1) window.history.back();
              else window.location.href = "/sparing/match";
            }}
            className="inline-flex items-center gap-1 text-sm font-medium text-white/80 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" /> Kembali
          </button>
        </div>
      </div>

      <div className="relative mx-auto max-w-3xl space-y-4 px-4 py-4">
        {message && (
          <p className={`flex items-start gap-2 rounded-lg px-3 py-2 text-sm ${message.kind === "success" ? "bg-green-50 text-green-700" : "bg-red-50 text-red-600"}`}>
            {message.kind === "success" ? <CheckCircle className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />}
            {message.text}
          </p>
        )}

        {view === "select" ? (
          <>
            <div className="grid gap-2 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:grid-cols-2">
              <label className="text-sm">
                <span className="mb-1 block font-medium">Tanggal</span>
                <input
                  type="date"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2"
                  value={selectedDate}
                  onChange={(e) => { setSelectedDate(e.target.value); setMatchId(""); setSelectedCourt(null); setView("select"); }}
                />
              </label>
              <label className="text-sm">
                <span className="mb-1 block font-medium">Turnamen Internal</span>
                <select
                  className="w-full rounded-lg border border-gray-300 px-3 py-2"
                  value={eventId}
                  onChange={(e) => { setEventId(e.target.value); setMatchId(""); setSelectedCourt(null); setView("select"); }}
                >
                  {filteredEvents.length === 0 && <option value="">Tidak ada turnamen di tanggal ini</option>}
                  {filteredEvents.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                </select>
              </label>
            </div>

            <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
              <label className="text-sm">
                <span className="mb-1 block font-medium">Pilih Court</span>
                <select
                  className="w-full rounded-lg border border-gray-300 px-3 py-2"
                  value={selectedCourt ?? ""}
                  onChange={(e) => setSelectedCourt(e.target.value ? Number(e.target.value) : null)}
                  disabled={!detail}
                >
                  <option value="">Pilih Court</option>
                  {detail && Array.from({ length: detail.tournament.courtCount }, (_, i) => i + 1).map((court) => {
                    const ms = detail.matches.filter((m) => m.court === court);
                    const doneCount = ms.filter((m) => m.status === "SELESAI").length;
                    return (
                      <option key={court} value={court}>
                        Court {court} ({doneCount}/{ms.length} selesai)
                      </option>
                    );
                  })}
                </select>
              </label>
              {!detail && <p className="mt-2 text-sm text-gray-400">Memuat turnamen...</p>}
            </div>

            {selectedCourt !== null && (
              <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
                <h2 className="mb-3 text-sm font-bold text-gray-800">Pertandingan Court {selectedCourt}</h2>
                {courtMatches.length === 0 ? (
                  <p className="py-6 text-center text-sm text-gray-400">Belum ada pertandingan di court ini.</p>
                ) : (
                  <div className="divide-y divide-gray-100">
                    {courtMatches.map((m) => (
                      <div key={m.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm font-bold text-gray-800">
                        <span className="w-7 shrink-0 text-center">{matchNumbers.get(m.id)}</span>
                        <span className="rounded bg-gray-100 px-2 py-1 text-xs">R{m.round}</span>
                        <span className="rounded bg-[var(--color-primary)]/10 px-2 py-1 text-xs">{m.category1 || "-"}</span>
                        <div className="min-w-44 flex-1">
                          <div>{teamName(m.team1Id)} — {playerName(m.p1aId)} & {playerName(m.p1bId)}</div>
                          <div>vs {teamName(m.team2Id)} — {playerName(m.p2aId)} & {playerName(m.p2bId)}</div>
                        </div>
                        <span className="w-16 text-center">{m.score1 !== null && m.score2 !== null ? `${m.score1} – ${m.score2}` : "–"}</span>
                        <span className={`rounded px-2 py-1 text-xs ${statusClass(m.status)}`}>{m.status}</span>
                        <button
                          onClick={() => openMatch(m)}
                          className="shrink-0 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-bold hover:bg-gray-100"
                        >
                          {m.status === "SELESAI" ? "Ubah Skor" : "Mulai"}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {selectedCourt === null && detail && (
              <p className="rounded-2xl border border-dashed border-gray-300 bg-white p-6 text-center text-sm text-gray-400">
                Pilih court di atas untuk melihat daftar pertandingannya.
              </p>
            )}
          </>
        ) : !match ? (
          <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-10 text-center text-sm text-gray-400">
            Belum ada pertandingan pada turnamen ini.
          </div>
        ) : (
          <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span className="rounded bg-gray-100 px-2 py-1">Ronde {match.round}</span>
              <span className="rounded bg-gray-100 px-2 py-1">Court {match.court}</span>
              <span className="rounded bg-[var(--color-primary)]/10 px-2 py-1 text-[var(--color-primary)]">
                {match.category1 || "-"} vs {match.category2 || "-"}
              </span>
              <span className={`inline-flex items-center gap-1 rounded px-2 py-1 ${statusClass(match.status)}`}>
                {match.status === "SELESAI" ? <CheckCircle className="h-3 w-3" /> : <AlertCircle className="h-3 w-3" />}
                {match.status}
              </span>
              <button
                type="button"
                onClick={backToCourtList}
                className="ml-auto inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-bold text-gray-700 hover:bg-gray-50"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Daftar Court
              </button>
            </div>

            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-1 flex-col items-start justify-center gap-1 text-left">
                <div className="text-sm font-bold text-gray-500">{teamName(leftTeam)}</div>
                <p className="text-lg font-bold leading-tight text-gray-900">
                  {playerName(leftPlayers[0] ?? null)} ({playerClass(leftPlayers[0] ?? null)})
                </p>
                <p className="text-lg font-bold leading-tight text-gray-900">
                  {playerName(leftPlayers[1] ?? null)} ({playerClass(leftPlayers[1] ?? null)})
                </p>
                {leftServe && <span className="inline-flex rounded-full bg-green-500 px-2 py-0.5 text-[10px] font-bold tracking-wide text-white">SERVE</span>}
              </div>
              <div className="flex flex-col items-center gap-1 px-3 pt-8">
                <span className="text-xs font-bold text-gray-300">VS</span>
                <button onClick={swapTeams} className="rounded-lg border border-gray-200 px-2 py-1 text-[10px] text-gray-400 hover:bg-gray-100 hover:text-gray-600" title="Tukar posisi tim">⇄</button>
              </div>
              <div className="flex flex-1 flex-col items-end justify-center gap-1 text-right">
                <div className="text-sm font-bold text-gray-500">{teamName(rightTeam)}</div>
                <p className="text-lg font-bold leading-tight text-gray-900">
                  {playerName(rightPlayers[0] ?? null)} ({playerClass(rightPlayers[0] ?? null)})
                </p>
                <p className="text-lg font-bold leading-tight text-gray-900">
                  {playerName(rightPlayers[1] ?? null)} ({playerClass(rightPlayers[1] ?? null)})
                </p>
                {rightServe && <span className="inline-flex rounded-full bg-green-500 px-2 py-0.5 text-[10px] font-bold tracking-wide text-white">SERVE</span>}
              </div>
            </div>

            <div className="mb-6 mt-2 flex flex-wrap items-center justify-center gap-3">
              <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600">
                {teamName(leftTeam)} vs {teamName(rightTeam)}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600">
                1 Game {target} poin
              </span>
              {startedAt && (
                <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600">
                  <Clock className="h-3 w-3" /> {fmtDuration(Math.floor((now - startedAt) / 1000))}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-6">
              <div className="flex flex-col items-center gap-3">
                <div className={`text-6xl font-bold tabular-nums ${displayS1 >= target ? "text-green-600" : "text-[var(--color-primary)]"}`}>
                  {displayS1}
                </div>
                <button onClick={() => addScore(isSwapped ? 2 : 1)} className="flex h-20 w-full max-w-[180px] items-center justify-center rounded-2xl bg-[var(--color-primary)] text-4xl font-bold text-white shadow-lg transition-all hover:brightness-110 active:scale-95">+</button>
                <button onClick={() => subtractScore(isSwapped ? 2 : 1)} className="flex h-12 w-full max-w-[180px] items-center justify-center rounded-xl border-2 border-gray-200 text-xl font-bold text-gray-500 shadow-sm hover:border-red-300 hover:bg-red-50 hover:text-red-500 active:scale-95 transition-all">−</button>
              </div>
              <div className="flex flex-col items-center gap-3">
                <div className={`text-6xl font-bold tabular-nums ${displayS2 >= target ? "text-green-600" : "text-[var(--color-primary)]"}`}>
                  {displayS2}
                </div>
                <button onClick={() => addScore(isSwapped ? 1 : 2)} className="flex h-20 w-full max-w-[180px] items-center justify-center rounded-2xl bg-[var(--color-primary)] text-4xl font-bold text-white shadow-lg transition-all hover:brightness-110 active:scale-95">+</button>
                <button onClick={() => subtractScore(isSwapped ? 1 : 2)} className="flex h-12 w-full max-w-[180px] items-center justify-center rounded-xl border-2 border-gray-200 text-xl font-bold text-gray-500 shadow-sm hover:border-red-300 hover:bg-red-50 hover:text-red-500 active:scale-95 transition-all">−</button>
              </div>
            </div>

            <div className="mt-6">
              <button onClick={() => setShowConfirm(true)} className="w-full rounded-xl bg-[var(--color-primary)] px-6 py-3 text-sm font-semibold text-white shadow-sm hover:brightness-110">
                {isEditing ? "Simpan Perubahan" : "Selesaikan Pertandingan"}
              </button>
            </div>
          </div>
        )}
      </div>

      {showConfirm && match && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4 backdrop-blur-sm" onClick={() => setShowConfirm(false)}>
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="mb-2 text-lg font-bold text-gray-900">{isEditing ? "Simpan Perubahan?" : "Selesaikan Pertandingan?"}</h3>
            <p className="mb-1 text-sm text-gray-600">
              {teamName(match.team1Id)} vs {teamName(match.team2Id)}
            </p>
            <p className="text-sm text-gray-600">
              Skor saat ini: <b>{s1} – {s2}</b>
            </p>
            {!won && (
              <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">
                Belum ada yang mencapai {target} poin. Skor tetap tersimpan, statusnya akan menjadi CEK SKOR sampai skor diperbaiki.
              </p>
            )}
            <div className="mt-4 flex justify-end gap-3">
              <button onClick={() => setShowConfirm(false)} className="rounded-xl border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50">Batal</button>
              <button disabled={saving} onClick={finishMatch} className="inline-flex items-center gap-2 rounded-xl bg-[var(--color-primary)] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:brightness-110 disabled:opacity-50">
                {saving ? <><Loader2 className="h-4 w-4 animate-spin" /> Menyimpan...</> : isEditing ? "Yakin, Simpan" : "Yakin, Selesai"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
