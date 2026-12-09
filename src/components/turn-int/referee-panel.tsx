"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "@/lib/api-store";
import { todayDateOnly } from "@/lib/utils";
import { writeLiveScore, readLiveScore } from "@/lib/firebase";
import { LoadingOverlay } from "@/components/turn-int/loading-overlay";
import type { ApiInternalDetail, ApiInternalMatch, ApiInternalTournament } from "@/lib/api-types";
import { LoadingSpinner } from "@/components/loading-spinner";
import { ArrowLeft, Loader2, AlertCircle, CheckCircle, Clock, Calendar, Trophy, Grid3X3, Play, Eye, User, Pencil, Users, Check } from "lucide-react";
import ShuttlecockIcon from "@/components/shuttlecock-icon";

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
  const [detailLoading, setDetailLoading] = useState(false);
  const [pbTheme, setPbTheme] = useState<{ name: string; logoUrl: string | null; primaryColor: string | null } | null>(null);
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
    setDetailLoading(true);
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
      } finally {
        if (!cancelled) setDetailLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId]);

  // Header mengikuti setting PB pemilik turnamen (nama, logo, warna utama)
  useEffect(() => {
    const pbId = detail?.tournament.pbId;
    if (!pbId || pbId === "default") { setPbTheme(null); return; }
    let cancelled = false;
    apiFetch<{ name?: string; logoUrl?: string | null; primaryColor?: string | null }>(`/api/pbs/${pbId}`)
      .then((d) => {
        if (!cancelled && d) setPbTheme({ name: d.name || "", logoUrl: d.logoUrl || null, primaryColor: d.primaryColor || null });
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [detail?.tournament.pbId]);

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
    if (saving || !detail || !match) return;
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
      <LoadingOverlay show={saving} text="Menyimpan skor..." />
      <LoadingOverlay show={detailLoading} text="Memuat turnamen..." />
      <div
        className="relative overflow-hidden bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-primary-hover)] pb-4 pt-4"
        style={pbTheme?.primaryColor ? { backgroundImage: `linear-gradient(135deg, ${pbTheme.primaryColor}, ${pbTheme.primaryColor}cc)` } : undefined}
      >
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -top-16 -left-16 h-48 w-48 rounded-full bg-white/10 blur-3xl" />
          <div className="absolute -bottom-10 -right-10 h-40 w-40 rounded-full bg-white/5 blur-2xl" />
        </div>
        <ShuttlecockIcon size={120} className="pointer-events-none absolute -right-3 -top-8 hidden text-white opacity-15 md:block" />
        <div className="relative mx-auto max-w-6xl px-4">
          {view !== "score" && (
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
          )}
          {view === "select" && (
            <div className="mt-2 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {pbTheme?.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={pbTheme.logoUrl} alt={pbTheme.name} className="h-10 w-10 shrink-0 rounded-full bg-white object-cover p-0.5" />
                ) : (
                  <ShuttlecockIcon size={36} className="shrink-0 text-white" />
                )}
                <div>
                  <h1 className="text-xl font-bold text-white sm:text-2xl">Daftar Pertandingan</h1>
                  <p className="text-sm font-medium text-white/70">
                    {pbTheme?.name ? `${pbTheme.name} • ` : ""}Mode Umpire • Input &amp; Kontrol Skor
                  </p>
                </div>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/40 px-3 py-1.5 text-xs font-semibold text-white">
                <User className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Mode Umpire</span>
                <span className="sm:hidden">Umpire</span>
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="relative mx-auto max-w-6xl space-y-4 px-4 py-4">
        {message && (
          <p className={`flex items-start gap-2 rounded-lg px-3 py-2 text-sm ${message.kind === "success" ? "bg-green-50 text-green-700" : "bg-red-50 text-red-600"}`}>
            {message.kind === "success" ? <CheckCircle className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />}
            {message.text}
          </p>
        )}

        {view === "select" ? (
          <>
            <div className="grid gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm md:grid-cols-3">
              <label className="text-sm">
                <span className="mb-1 flex items-center gap-1.5 font-bold text-gray-800"><Calendar className="h-4 w-4 text-gray-500" /> Tanggal</span>
                <input
                  type="date"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2"
                  value={selectedDate}
                  onChange={(e) => { setSelectedDate(e.target.value); setMatchId(""); setSelectedCourt(null); setView("select"); }}
                />
              </label>
              <label className="text-sm">
                <span className="mb-1 flex items-center gap-1.5 font-bold text-gray-800"><Trophy className="h-4 w-4 text-gray-500" /> Turnamen Internal</span>
                <select
                  className="w-full rounded-lg border border-gray-300 px-3 py-2"
                  value={eventId}
                  onChange={(e) => { setEventId(e.target.value); setMatchId(""); setSelectedCourt(null); setView("select"); }}
                >
                  {filteredEvents.length === 0 && <option value="">Tidak ada turnamen di tanggal ini</option>}
                  {filteredEvents.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                </select>
              </label>
              <label className="text-sm">
                <span className="mb-1 flex items-center gap-1.5 font-bold text-gray-800"><Grid3X3 className="h-4 w-4 text-gray-500" /> Pilih Court</span>
                <select
                  className="w-full rounded-lg border border-gray-300 px-3 py-2"
                  value={selectedCourt ?? ""}
                  onChange={(e) => setSelectedCourt(e.target.value ? Number(e.target.value) : null)}
                  disabled={!detail || detailLoading}
                >
                  <option value="">{detailLoading ? "Memuat court..." : "Pilih Court"}</option>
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
              {!detail && <p className="text-sm text-gray-400 md:col-span-3">Memuat turnamen...</p>}
            </div>

            {selectedCourt !== null && (
              <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
                <div className="mb-3 flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--color-primary)] text-white">
                    <Grid3X3 className="h-4 w-4" />
                  </span>
                  <h2 className="text-base font-bold text-gray-900">Pertandingan Court {selectedCourt}</h2>
                  <span className="ml-auto rounded-full bg-green-50 px-2.5 py-1 text-xs font-bold text-green-700">{courtMatches.length} Pertandingan</span>
                </div>
                {courtMatches.length === 0 ? (
                  <p className="py-6 text-center text-sm text-gray-400">Belum ada pertandingan di court ini.</p>
                ) : (
                  <>
                    {/* Desktop: tabel */}
                    <div className="hidden overflow-hidden rounded-xl border border-gray-100 lg:block">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="bg-[var(--color-primary)] text-left text-white">
                            <th className="w-10 px-3 py-2.5 font-bold">#</th>
                            <th className="px-3 py-2.5 font-bold">Ronde</th>
                            <th className="px-3 py-2.5 font-bold">Kategori</th>
                            <th className="px-3 py-2.5 font-bold">Pertandingan</th>
                            <th className="px-3 py-2.5 text-center font-bold">Skor</th>
                            <th className="px-3 py-2.5 font-bold">Status</th>
                            <th className="px-3 py-2.5 text-right font-bold">Aksi</th>
                          </tr>
                        </thead>
                        <tbody>
                          {courtMatches.map((m) => (
                            <tr key={m.id} className="border-b border-gray-100 last:border-0">
                              <td className="px-3 py-2.5 font-bold text-gray-800">{matchNumbers.get(m.id)}</td>
                              <td className="px-3 py-2.5"><span className="rounded bg-gray-100 px-2 py-1 text-xs font-bold text-gray-600">R{m.round}</span></td>
                              <td className="px-3 py-2.5"><span className="rounded bg-[var(--color-primary)]/10 px-2 py-1 text-xs font-bold text-[var(--color-primary)]">{m.category1 || "-"}</span></td>
                              <td className="px-3 py-2.5">
                                <div className="font-bold text-gray-900">{teamName(m.team1Id)} — {playerName(m.p1aId)} &amp; {playerName(m.p1bId)}</div>
                                <div className="font-medium text-gray-500">vs {teamName(m.team2Id)} — {playerName(m.p2aId)} &amp; {playerName(m.p2bId)}</div>
                              </td>
                              <td className="px-3 py-2.5 text-center font-bold text-gray-900">{m.score1 !== null && m.score2 !== null ? `${m.score1} – ${m.score2}` : "–"}</td>
                              <td className="px-3 py-2.5">
                                <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${statusClass(m.status)}`}>
                                  {m.status === "SELESAI" ? <CheckCircle className="h-3.5 w-3.5" /> : m.status === "BELUM LENGKAP" ? <Clock className="h-3.5 w-3.5" /> : <AlertCircle className="h-3.5 w-3.5" />}
                                  {m.status}
                                </span>
                              </td>
                              <td className="px-3 py-2.5 text-right">
                                <button
                                  onClick={() => openMatch(m)}
                                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-bold ${m.status === "SELESAI" ? "border border-gray-300 bg-white text-gray-800 hover:bg-gray-100" : "bg-[var(--color-primary)] text-white hover:brightness-110"}`}
                                >
                                  {m.status === "SELESAI" ? <><Eye className="h-4 w-4" /> Ubah Skor</> : <><Play className="h-4 w-4" /> Mulai</>}
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Tablet & mobile: kartu */}
                    <div className="grid gap-3 sm:grid-cols-2 lg:hidden">
                      {courtMatches.map((m) => {
                        const done = m.status === "SELESAI";
                        return (
                          <div key={m.id} className={`rounded-xl border p-3 ${done ? "border-green-200 bg-green-50" : "border-gray-200 bg-white"}`}>
                            <div className="flex items-center gap-2">
                              <span className="text-base font-black text-gray-900">#{matchNumbers.get(m.id)}</span>
                              <span className="rounded bg-gray-100 px-2 py-1 text-xs font-bold text-gray-600">R{m.round}</span>
                              <span className="rounded bg-[var(--color-primary)]/10 px-2 py-1 text-xs font-bold text-[var(--color-primary)]">{m.category1 || "-"}</span>
                              <span className={`ml-auto inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${statusClass(m.status)}`}>
                                {done ? <CheckCircle className="h-3.5 w-3.5" /> : m.status === "BELUM LENGKAP" ? <Clock className="h-3.5 w-3.5" /> : <AlertCircle className="h-3.5 w-3.5" />}
                                {m.status}
                              </span>
                            </div>
                            <div className="mt-2 text-sm font-bold text-gray-900">{teamName(m.team1Id)} — {playerName(m.p1aId)} &amp; {playerName(m.p1bId)}</div>
                            <div className="text-sm font-semibold text-gray-600">vs {teamName(m.team2Id)} — {playerName(m.p2aId)} &amp; {playerName(m.p2bId)}</div>
                            {m.score1 !== null && m.score2 !== null && (
                              <div className="mt-2">
                                <span className="inline-block rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-sm font-bold text-gray-900">{m.score1} – {m.score2}</span>
                              </div>
                            )}
                            <button
                              onClick={() => openMatch(m)}
                              className={`mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2.5 text-sm font-bold ${done ? "border border-gray-300 bg-white text-gray-800 hover:bg-gray-100" : "bg-[var(--color-primary)] text-white hover:brightness-110"}`}
                            >
                              {done ? <><Pencil className="h-4 w-4" /> Ubah Skor</> : <><Play className="h-4 w-4" /> Mulai</>}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </>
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
          <div className="mx-auto w-full max-w-3xl rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex flex-wrap items-center gap-2 text-sm font-semibold">
              <span className="rounded-lg bg-gray-100 px-3 py-1.5">Ronde {match.round}</span>
              <span className="rounded-lg bg-gray-100 px-3 py-1.5">Court {match.court}</span>
              <span className="rounded-lg bg-[var(--color-primary)]/10 px-3 py-1.5 text-[var(--color-primary)]">
                {match.category1 || "-"} vs {match.category2 || "-"}
              </span>
              <span className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 ${statusClass(match.status)}`}>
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

            <div className="relative grid grid-cols-2 gap-3 sm:gap-4">
              <div className="relative min-h-[160px] overflow-hidden rounded-2xl bg-[var(--color-primary)]/10 p-5 sm:min-h-[180px]">
                <ShuttlecockIcon size={120} className="pointer-events-none absolute -right-4 top-1/2 -translate-y-1/2 rotate-45 text-[var(--color-primary)] opacity-20" />
                <span className="relative inline-block rounded-full bg-[var(--color-primary)]/15 px-3 py-1 text-sm font-bold text-[var(--color-primary)]">{teamName(leftTeam)}</span>
                <p className="relative mt-4 text-2xl font-extrabold leading-tight text-gray-900 sm:text-3xl">
                  {playerName(leftPlayers[0] ?? null)} ({playerClass(leftPlayers[0] ?? null)})
                </p>
                <p className="relative text-2xl font-extrabold leading-tight text-gray-900 sm:text-3xl">
                  {playerName(leftPlayers[1] ?? null)} ({playerClass(leftPlayers[1] ?? null)})
                </p>
                {leftServe && <span className="absolute bottom-4 right-4 rounded-full bg-green-600 px-4 py-1.5 text-sm font-extrabold tracking-wide text-white">SERVE</span>}
              </div>
              <div className="absolute left-1/2 top-1/2 z-10 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1.5">
                <span className="flex h-14 w-14 items-center justify-center rounded-full border border-gray-200 bg-white text-base font-black text-[var(--color-primary)] shadow-lg">VS</span>
                <button onClick={swapTeams} className="flex h-10 w-10 items-center justify-center rounded-full border border-gray-200 bg-white text-lg font-bold text-gray-500 shadow hover:bg-gray-100 hover:text-gray-700" title="Tukar posisi tim">⇄</button>
              </div>
              <div className="relative min-h-[160px] overflow-hidden rounded-2xl bg-[var(--color-primary)]/10 p-5 sm:min-h-[180px]">
                <ShuttlecockIcon size={120} className="pointer-events-none absolute -right-4 top-1/2 -translate-y-1/2 rotate-45 text-[var(--color-primary)] opacity-20" />
                <span className="relative inline-block rounded-full bg-[var(--color-primary)]/15 px-3 py-1 text-sm font-bold text-[var(--color-primary)]">{teamName(rightTeam)}</span>
                <p className="relative mt-4 text-2xl font-extrabold leading-tight text-gray-900 sm:text-3xl">
                  {playerName(rightPlayers[0] ?? null)} ({playerClass(rightPlayers[0] ?? null)})
                </p>
                <p className="relative text-2xl font-extrabold leading-tight text-gray-900 sm:text-3xl">
                  {playerName(rightPlayers[1] ?? null)} ({playerClass(rightPlayers[1] ?? null)})
                </p>
                {rightServe && <span className="absolute bottom-4 right-4 rounded-full bg-green-600 px-4 py-1.5 text-sm font-extrabold tracking-wide text-white">SERVE</span>}
              </div>
            </div>

            <div className="mb-6 mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 rounded-xl bg-gray-100 px-4 py-2.5 text-sm font-semibold text-gray-700">
              <span className="inline-flex items-center gap-1.5">
                <Users className="h-4 w-4 text-gray-500" />
                {teamName(leftTeam)} vs {teamName(rightTeam)}
              </span>
              <span className="hidden h-4 w-px bg-gray-300 sm:block" />
              <span className="inline-flex items-center gap-1.5">
                <ShuttlecockIcon size={16} className="text-gray-500" />
                1 Game ({target} poin)
              </span>
              {startedAt && (
                <>
                  <span className="hidden h-4 w-px bg-gray-300 sm:block" />
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-4 w-4 text-gray-500" /> {fmtDuration(Math.floor((now - startedAt) / 1000))}
                  </span>
                </>
              )}
            </div>

            <div className="relative grid grid-cols-2 gap-6">
              <span className="pointer-events-none absolute left-1/2 top-0 hidden h-28 w-px bg-gray-200 sm:block" />
              <div className="flex flex-col items-center gap-3">
                <div className={`text-6xl font-black tabular-nums sm:text-7xl ${displayS1 >= target ? "text-green-600" : "text-[var(--color-primary)]"}`}>
                  {displayS1}
                </div>
                <button onClick={() => addScore(isSwapped ? 2 : 1)} className="flex h-16 w-full items-center justify-center rounded-2xl bg-[var(--color-primary)] text-4xl font-bold text-white shadow-lg transition-all hover:brightness-110 active:scale-95 sm:h-20">+</button>
                <button onClick={() => subtractScore(isSwapped ? 2 : 1)} className="flex h-12 w-full items-center justify-center rounded-xl border border-gray-200 bg-gray-50 text-xl font-bold text-gray-500 shadow-sm hover:border-red-300 hover:bg-red-50 hover:text-red-500 active:scale-95 transition-all">−</button>
              </div>
              <div className="flex flex-col items-center gap-3">
                <div className={`text-6xl font-black tabular-nums sm:text-7xl ${displayS2 >= target ? "text-green-600" : "text-[var(--color-primary)]"}`}>
                  {displayS2}
                </div>
                <button onClick={() => addScore(isSwapped ? 1 : 2)} className="flex h-16 w-full items-center justify-center rounded-2xl bg-[var(--color-primary)] text-4xl font-bold text-white shadow-lg transition-all hover:brightness-110 active:scale-95 sm:h-20">+</button>
                <button onClick={() => subtractScore(isSwapped ? 1 : 2)} className="flex h-12 w-full items-center justify-center rounded-xl border border-gray-200 bg-gray-50 text-xl font-bold text-gray-500 shadow-sm hover:border-red-300 hover:bg-red-50 hover:text-red-500 active:scale-95 transition-all">−</button>
              </div>
            </div>

            <div className="mt-6">
              <button onClick={() => setShowConfirm(true)} disabled={saving} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--color-primary)] px-6 py-3.5 text-base font-bold text-white shadow-sm hover:brightness-110 disabled:opacity-50">
                <Check className="h-5 w-5" />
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
