"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useControlData, useApi, apiFetch } from "@/lib/api-store";
import type { ApiMatch, ApiSchedule, ApiMember, ApiAttendance, ApiMatchHistory } from "@/lib/api-types";
import { useToast } from "@/components/toast";
import { Swords, UserPlus, Trophy, Medal, Users, Check, XIcon, Plus, ListChecks, Play, BarChart3, Pencil, Clock, Radio, Timer, Star, Loader2, Shuffle } from "lucide-react";
import CourtIcon from "@/components/court-icon";
import { LoadingSpinner } from "@/components/loading-spinner";
import { buildPairingSuggestions, type PairingRecord, type PairingSuggestion } from "@/lib/pairing";
import { toDateOnly, todayDateOnly } from "@/lib/utils";

type Group = { id: string; name: string; memberIds: string[] };

const courtColors = [
  { bg: "bg-green-500", border: "border-green-500", text: "text-green-600", badge: "bg-green-100 text-green-700", badgeIcon: "text-green-500", liveBadge: "bg-green-500 text-white" },
  { bg: "bg-blue-500", border: "border-blue-500", text: "text-blue-600", badge: "bg-blue-100 text-blue-700", badgeIcon: "text-blue-500", liveBadge: "bg-blue-500 text-white" },
  { bg: "bg-purple-500", border: "border-purple-500", text: "text-purple-600", badge: "bg-purple-100 text-purple-700", badgeIcon: "text-purple-500", liveBadge: "bg-purple-500 text-white" },
  { bg: "bg-amber-500", border: "border-amber-500", text: "text-amber-600", badge: "bg-amber-100 text-amber-700", badgeIcon: "text-amber-500", liveBadge: "bg-amber-500 text-white" },
  { bg: "bg-rose-500", border: "border-rose-500", text: "text-rose-600", badge: "bg-rose-100 text-rose-700", badgeIcon: "text-rose-500", liveBadge: "bg-rose-500 text-white" },
];

export default function MabarPage() {
  const controlData = useControlData(0);
  const schedules = controlData.schedules;
  const members = controlData.members;
  const matches = controlData.matches;
  const schedulesLoaded = controlData.loaded;
  const membersLoaded = controlData.loaded;
  const matchesLoaded = controlData.loaded;
  const refreshControl = controlData.refresh;

  const { items: attendances, update: updateAtt, add: addAtt, remove: removeAtt, batch: batchAtt, loaded: attendancesLoaded, refresh: refreshAttendances } = useApi<ApiAttendance>("attendances", "", 60000);
  const { items: history, add: addHistory, loaded: historyLoaded, refresh: refreshHistory } = useApi<ApiMatchHistory>("match-history");

  const pbId = typeof window !== "undefined" ? (JSON.parse(localStorage.getItem("user") || "{}").pbId || "") : "";
  const updateSchedule = async (id: string, data: Record<string, unknown>) => apiFetch<ApiSchedule>(`/api/schedules/${id}`, { method: "PUT", body: JSON.stringify(data), headers: { "Content-Type": "application/json", "x-pb-id": pbId } });
  const addMatch = async (data: Record<string, unknown>) => apiFetch<ApiMatch>(`/api/matches`, { method: "POST", body: JSON.stringify(data), headers: { "Content-Type": "application/json", "x-pb-id": pbId } });
  const updateMatch = async (id: string, data: Record<string, unknown>) => apiFetch<ApiMatch>(`/api/matches/${id}`, { method: "PUT", body: JSON.stringify(data), headers: { "Content-Type": "application/json", "x-pb-id": pbId } });
  const removeMatch = async (id: string) => { await apiFetch(`/api/matches/${id}`, { method: "DELETE", headers: { "Content-Type": "application/json", "x-pb-id": pbId } }); };

  const today = todayDateOnly();
  const todaySchedules = schedules.filter((s) => toDateOnly(s.date) === today && s.status !== "cancelled");
  const selId = todaySchedules[0]?.id || "";
  const schedule = schedules.find((s) => s.id === selId);
  const noSchedule = todaySchedules.length === 0;

  const atts = useMemo(() => attendances.filter((a) => a.scheduleId === selId), [attendances, selId]);
  const hadirIds = useMemo(() => Array.from(new Set(atts.filter((a) => a.status === "hadir").map((a) => a.memberId).filter((x): x is string => Boolean(x)))), [atts]);
  const invitedIds = useMemo(() => Array.from(new Set(atts.map((a) => a.memberId).filter((x): x is string => Boolean(x)))), [atts]);

  const courts = useMemo(() => {
    if (!schedule?.courts) return [];
    try { return JSON.parse(schedule.courts) as { name: string; startTime: string; endTime: string }[]; } catch { return []; }
  }, [schedule]);

  const scheduleMatches = useMemo(() => matches.filter((m) => m.scheduleId === selId), [matches, selId]);
  const activeMatchIds = useMemo(() => {
    const ids = new Set<string>();
    scheduleMatches.filter((m) => m.status !== "completed").forEach((m) => { [m.team1Player1Id, m.team1Player2Id, m.team2Player1Id, m.team2Player2Id].forEach((id) => ids.add(id)); });
    return ids;
  }, [scheduleMatches]);
  const draftMatches = useMemo(() => scheduleMatches.filter((m) => m.courtNumber === null && m.status === "scheduled"), [scheduleMatches]);
  const liveMatches = useMemo(() => scheduleMatches.filter((m) => m.courtNumber !== null && m.status === "scheduled"), [scheduleMatches]);
  const doneMatches = useMemo(() => scheduleMatches.filter((m) => m.status === "completed"), [scheduleMatches]);

  const [showSearch, setShowSearch] = useState(false);
  const [searchQ, setSearchQ] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [editMatch, setEditMatch] = useState<ApiMatch | null>(null);
  const [showStats, setShowStats] = useState(false);
  const [showAbsen, setShowAbsen] = useState(false);
  const [showReferensi, setShowReferensi] = useState(false);
  const [showGroups, setShowGroups] = useState(false);
  const [groups, setGroups] = useState<Group[]>([]);
  const groupsLoadedRef = useRef(false);
  const [pairMode, setPairMode] = useState<"all" | string>("all");

  useEffect(() => {
    try {
      const raw = localStorage.getItem(`mabar-groups`);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (raw) setGroups(JSON.parse(raw) as Group[]);
    } catch {}
    groupsLoadedRef.current = true;
  }, []);
  useEffect(() => {
    if (!groupsLoadedRef.current) return;
    try { localStorage.setItem(`mabar-groups`, JSON.stringify(groups)); } catch {}
  }, [groups]);
  const [assignCourtFor, setAssignCourtFor] = useState<string | null>(null);
  const [scoringByCourt, setScoringByCourt] = useState<Record<number, string | null>>({});
  const [scoringMatch, setScoringMatch] = useState<ApiMatch | null>(null);
  const scoringDirtyRef = useRef(false);
  const scoringSwappedRef = useRef(false);
  const scoringStartedIdsRef = useRef<Set<string>>(new Set());

  // Skor disimpan lokal selama pertandingan berjalan. Flush ke DB hanya saat
  // akhir game, akhir pertandingan, atau tab ditutup/di-background.
  useEffect(() => {
    if (!scoringMatch) return;
    const flush = () => {
      if (!scoringDirtyRef.current) return;
      const m = scoringMatch;
      scoringSaveToSupabase(m.id, scoringBuildScorePayload(m));
      scoringDirtyRef.current = false;
    };
    const onVis = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [scoringMatch]);
  const [scoringCurGame, setScoringCurGame] = useState<1 | 2 | 3>(1);
  const [scoringSaving, setScoringSaving] = useState(false);
  const [scoringLoading, setScoringLoading] = useState(false);
  const [scoringCockCount, setScoringCockCount] = useState("1");
  const [scoringStartedAt, setScoringStartedAt] = useState<number | null>(null);
  const scoringStartedAtRef = useRef<string | null>(null);
  const [scoringNow, setScoringNow] = useState(Date.now());
  const [scoringConfirmFinish, setScoringConfirmFinish] = useState(false);
  const [scoringFinishAsDraw, setScoringFinishAsDraw] = useState(false);
  const [scoringConfirmGame3, setScoringConfirmGame3] = useState(false);
  const { toast } = useToast();

  const [refreshing, setRefreshing] = useState(false);
  const refreshAll = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([refreshControl(), refreshAttendances(), refreshHistory()]);
    } finally {
      setRefreshing(false);
    }
  }, [refreshControl, refreshAttendances, refreshHistory]);

  function getGameMode(): string {
    if (!schedule?.notes) return "";
    try { const n = JSON.parse(schedule.notes); if (n.gameMode) return n.gameMode; } catch {}
    return "";
  }
  const [gameMode, setGameMode] = useState("");
  useEffect(() => { setGameMode(getGameMode()); }, [schedule?.notes]);

  async function saveGameMode(mode: string) {
    if (!schedule) return;
    setGameMode(mode);
    let merged: Record<string, unknown> = { gameMode: mode };
    if (schedule.notes) {
      try { merged = { ...JSON.parse(schedule.notes), gameMode: mode }; } catch { merged = { text: schedule.notes, gameMode: mode }; }
    }
    await updateSchedule(schedule.id, { notes: JSON.stringify(merged) });
  }

  const uniqueClasses = useMemo(() => [...new Set(members.map((m) => m.class))].sort(), [members]);

  const playerMatchCounts = useMemo(() => {
    const count = new Map<string, number>();
    scheduleMatches.forEach((m) => {
      const ids = [m.team1Player1Id, m.team1Player2Id, m.team2Player1Id, m.team2Player2Id];
      ids.forEach((id) => count.set(id, (count.get(id) || 0) + 1));
    });
    return count;
  }, [scheduleMatches]);

  const stats = useMemo(() => {
    const map = new Map<string, { wins: number; losses: number; total: number }>();
    history.forEach((h) => {
      const s = map.get(h.memberId) || { wins: 0, losses: 0, total: 0 };
      s.total++; if (h.result === "win") s.wins++; else if (h.result === "lose") s.losses++;
      map.set(h.memberId, s);
    });
    return map;
  }, [history]);

  function getName(id: string) { return members.find((m) => m.id === id)?.name || "—"; }
  function getMember(id: string) { return members.find((m) => m.id === id); }

  async function toggleHadir(memberId: string) {
    const existing = atts.find((a) => a.memberId === memberId);
    if (!existing) { await addAtt({ scheduleId: selId, memberId, status: "hadir" }); return; }
    if (existing.status === "hadir") { await updateAtt(existing.id, { status: "tidak_jadi" }); }
    else if (existing.status === "tidak_jadi") { await removeAtt(existing.id); }
    else { await updateAtt(existing.id, { status: "hadir" }); }
  }

  async function addPeserta(memberId: string) {
    const existing = atts.find((a) => a.memberId === memberId);
    if (!existing) await addAtt({ scheduleId: selId, memberId, status: "undangan" });
    else if (existing.status === "tidak_jadi") await updateAtt(existing.id, { status: "undangan" });
    setShowSearch(false); setSearchQ("");
  }

  async function handleCreate(data: { team1: [string, string]; team2: [string, string]; totalGames: number; notes?: string }) {
    if (editMatch) {
      await updateMatch(editMatch.id, {
        team1Player1Id: data.team1[0], team1Player2Id: data.team1[1],
        team2Player1Id: data.team2[0], team2Player2Id: data.team2[1],
        totalGames: data.totalGames, notes: data.notes,
      });
    } else {
      await addMatch({ scheduleId: selId, courtNumber: null, round: draftMatches.length + liveMatches.length + 1, team1Player1Id: data.team1[0], team1Player2Id: data.team1[1], team2Player1Id: data.team2[0], team2Player2Id: data.team2[1], totalGames: data.totalGames, notes: data.notes, status: "scheduled" });
    }
    setShowCreate(false); setEditMatch(null);
  }

  async function handleSelesai() { if (schedule) await updateSchedule(schedule.id, { status: "completed" }); }

  async function assignCourt(matchId: string, courtIdx: number) {
    await updateMatch(matchId, { courtNumber: courtIdx + 1 });
    setAssignCourtFor(null);
  }

  async function handleScore(match: ApiMatch, score1: number, score2: number, cockCount: number, score1g2?: number, score2g2?: number, score1g3?: number, score2g3?: number, skipHistory = false, notes?: string) {
    const m = match;
    let winner: number | null = null;
    if (m.totalGames === 1) {
      winner = score1 > score2 ? 1 : score2 > score1 ? 2 : null;
    } else {
      const g1w = score1 > score2 ? 1 : score2 > score1 ? 2 : null;
      const g2w = score1g2 !== undefined && score2g2 !== undefined ? (score1g2 > score2g2 ? 1 : score2g2 > score1g2 ? 2 : null) : null;
      const g3w = score1g3 !== undefined && score2g3 !== undefined ? (score1g3 > score2g3 ? 1 : score2g3 > score1g3 ? 2 : null) : null;
      const wins1 = (g1w === 1 ? 1 : 0) + (g2w === 1 ? 1 : 0) + (g3w === 1 ? 1 : 0);
      const wins2 = (g1w === 2 ? 1 : 0) + (g2w === 2 ? 1 : 0) + (g3w === 2 ? 1 : 0);
      winner = wins1 > wins2 ? 1 : wins2 > wins1 ? 2 : null;
    }
    const upd: Record<string, unknown> = { scoreTeam1: score1, scoreTeam2: score2, winnerTeam: winner, status: "completed", cockCount };
    if (score1g2 !== undefined) { upd.scoreTeam1Game2 = score1g2; upd.scoreTeam2Game2 = score2g2; }
    if (score1g3 !== undefined) { upd.scoreTeam1Game3 = score1g3; upd.scoreTeam2Game3 = score2g3; } else { upd.scoreTeam1Game3 = null; upd.scoreTeam2Game3 = null; }
    if (notes !== undefined) upd.notes = notes;
    // Bila sisi tim pernah ditukar, ID pemain ikut disimpan agar skor tetap cocok.
    if (scoringSwappedRef.current) {
      upd.team1Player1Id = m.team1Player1Id;
      upd.team1Player2Id = m.team1Player2Id;
      upd.team2Player1Id = m.team2Player1Id;
      upd.team2Player2Id = m.team2Player2Id;
    }
    await updateMatch(m.id, upd);
    const team1 = [m.team1Player1Id, m.team1Player2Id], team2 = [m.team2Player1Id, m.team2Player2Id];
    if (skipHistory) return;
    for (const memberId of [...team1, ...team2]) {
      const isTeam1 = team1.includes(memberId);
      const partnerId = isTeam1 ? team1.find((id) => id !== memberId)! : team2.find((id) => id !== memberId)!;
      const opp = isTeam1 ? team2 : team1;
      let result: string;
      if (winner === null) result = "draw";
      else if ((isTeam1 && winner === 1) || (!isTeam1 && winner === 2)) result = "win";
      else result = "lose";
      await addHistory({ matchId: m.id, memberId, partnerId, opponent1Id: opp[0], opponent2Id: opp[1], result });
    }
  }

  async function handleFinish(matchId: string) {
    if (!matches.some((x) => x.id === matchId)) return;
    await updateMatch(matchId, { status: "completed", winnerTeam: null });
  }

  function scoringModeLabel(m: ApiMatch): string {
    const ml: Record<string, string> = { "1-30": "1-30", "1-42": "1-42", "2-21": "2-21", "2-15": "2-15" };
    if (m.notes && ml[m.notes]) return m.notes;
    return m.totalGames === 2 ? "2-21" : "1-30";
  }
  function scoringIsTwoGame(m: ApiMatch): boolean {
    return scoringModeLabel(m).startsWith("2-");
  }
  function scoringSaveToSupabase(id: string, data: Record<string, unknown>) {
    const pbId = JSON.parse(localStorage.getItem("user") || "{}").pbId || "";
    fetch(`/api/matches/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", "x-pb-id": pbId },
      body: JSON.stringify(data),
      keepalive: true,
    }).catch(() => {});
  }
  /** Payload skor lengkap — dipakai flush saat akhir game / akhir match / tab ditutup. */
  function scoringBuildScorePayload(m: ApiMatch, extra: Record<string, unknown> = {}): Record<string, unknown> {
    const payload: Record<string, unknown> = {
      scoreTeam1: m.scoreTeam1 ?? null,
      scoreTeam2: m.scoreTeam2 ?? null,
      scoreTeam1Game2: m.scoreTeam1Game2 ?? null,
      scoreTeam2Game2: m.scoreTeam2Game2 ?? null,
      scoreTeam1Game3: m.scoreTeam1Game3 ?? null,
      scoreTeam2Game3: m.scoreTeam2Game3 ?? null,
      notes: m.notes ?? null,
    };
    // Tim hanya ikut ditulis bila pernah ditukar (pemain diganti sisi).
    if (scoringSwappedRef.current) {
      payload.team1Player1Id = m.team1Player1Id;
      payload.team1Player2Id = m.team1Player2Id;
      payload.team2Player1Id = m.team2Player1Id;
      payload.team2Player2Id = m.team2Player2Id;
    }
    return { ...payload, ...extra };
  }
  function scoringGetTimeNotes(extra: Record<string, unknown>) {
    const existing = scoringMatch?.notes;
    let obj: Record<string, unknown> = {};
    if (existing) {
      try { obj = JSON.parse(existing); } catch { obj = { text: existing }; }
    }
    if (scoringStartedAtRef.current && !extra.startedAt) obj.startedAt = scoringStartedAtRef.current;
    return JSON.stringify({ ...obj, ...extra });
  }
  function openScoringScore(m: ApiMatch) {
    setScoringByCourt((p) => ({ ...p, [m.courtNumber ?? 0]: m.id }));
    setScoringMatch(m);
    setScoringCurGame(1);
    scoringDirtyRef.current = false;
    scoringSwappedRef.current = false;
    setScoringLoading(false);
  }
  function closeScoringScore() {
    setScoringMatch(null);
    setScoringByCourt((p) => { const n = { ...p }; Object.keys(n).forEach((k) => { if (n[Number(k)] === scoringMatch?.id) n[Number(k)] = null; }); return n; });
    setScoringConfirmFinish(false); setScoringConfirmGame3(false);
  }

  useEffect(() => {
    if (!scoringMatch) { setScoringStartedAt(null); scoringStartedAtRef.current = null; return; }
    if (scoringMatch.scoreTeam1 !== null || scoringMatch.scoreTeam2 !== null) {
      setScoringStartedAt(new Date(scoringMatch.updatedAt).getTime());
      if (scoringMatch.notes) {
        try { const n = JSON.parse(scoringMatch.notes); if (n.startedAt) scoringStartedAtRef.current = n.startedAt; } catch {}
      }
      if (!scoringStartedAtRef.current) scoringStartedAtRef.current = scoringMatch.updatedAt;
    } else {
      const startIso = new Date().toISOString();
      setScoringStartedAt(Date.now());
      scoringStartedAtRef.current = startIso;
      const notesStr = scoringGetTimeNotes({ startedAt: startIso });
      const next = { ...scoringMatch, scoreTeam1: 0, scoreTeam2: 0, notes: notesStr } as ApiMatch;
      setScoringMatch(next);
      if (!scoringStartedIdsRef.current.has(scoringMatch.id)) {
        scoringStartedIdsRef.current.add(scoringMatch.id);
        scoringSaveToSupabase(next.id, { scoreTeam1: 0, scoreTeam2: 0, notes: notesStr });
      }
      scoringDirtyRef.current = false;
    }
  }, [scoringMatch?.id]);

  useEffect(() => {
    if (!scoringStartedAt) return;
    const id = setInterval(() => setScoringNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [scoringStartedAt]);

  useEffect(() => {
    if (!scoringMatch) return;
    let g1Finished = false, g2Finished = false;
    if (scoringMatch.notes) {
      try { const n = JSON.parse(scoringMatch.notes); g1Finished = n.game1Finished === true; g2Finished = n.game2Finished === true; } catch {}
    }
    if (scoringIsTwoGame(scoringMatch)) {
      if ((scoringMatch.scoreTeam1Game3 || 0) > 0 || (scoringMatch.scoreTeam2Game3 || 0) > 0 || g2Finished) setScoringCurGame(3);
      else if ((scoringMatch.scoreTeam1Game2 || 0) > 0 || (scoringMatch.scoreTeam2Game2 || 0) > 0 || g1Finished) setScoringCurGame(2);
      else setScoringCurGame(1);
    }
  }, [scoringMatch?.id, scoringMatch?.totalGames]);

  function scoringIsGameWon(s1: number, s2: number, m: ApiMatch): boolean {
    const lbl = scoringModeLabel(m);
    const target = lbl === "1-42" ? 42 : lbl === "1-30" ? 30 : lbl === "2-15" ? 15 : 21;
    if (s1 >= target && s1 - s2 >= 2) return true;
    if (s2 >= target && s2 - s1 >= 2) return true;
    const cap = target === 15 ? 17 : 30;
    if (s1 >= cap || s2 >= cap) return true;
    return false;
  }
  function scoringAddScore(team: 1 | 2) {
    if (!scoringMatch) return;
    scoringDirtyRef.current = true;
    const m = scoringMatch;
    const s1 = m.scoreTeam1 || 0, s2 = m.scoreTeam2 || 0;
    if (!scoringIsTwoGame(m)) {
      const ns1 = team === 1 ? s1 + 1 : s1;
      const ns2 = team === 2 ? s2 + 1 : s2;
      setScoringMatch({ ...m, scoreTeam1: ns1, scoreTeam2: ns2, lastScorer: team } as unknown as ApiMatch);
      return;
    }
    const g2s1 = m.scoreTeam1Game2 || 0, g2s2 = m.scoreTeam2Game2 || 0;
    const g3s1 = m.scoreTeam1Game3 || 0, g3s2 = m.scoreTeam2Game3 || 0;
    if (scoringCurGame === 1) {
      if (scoringIsGameWon(s1, s2, m)) return;
      const ns1 = team === 1 ? s1 + 1 : s1, ns2 = team === 2 ? s2 + 1 : s2;
      setScoringMatch({ ...m, scoreTeam1: ns1, scoreTeam2: ns2, lastScorer: team } as unknown as ApiMatch);
    } else if (scoringCurGame === 2) {
      if (scoringIsGameWon(g2s1, g2s2, m)) return;
      const ns1 = team === 1 ? g2s1 + 1 : g2s1, ns2 = team === 2 ? g2s2 + 1 : g2s2;
      setScoringMatch({ ...m, scoreTeam1Game2: ns1, scoreTeam2Game2: ns2, lastScorer: team } as unknown as ApiMatch);
    } else {
      if (scoringIsGameWon(g3s1, g3s2, m)) return;
      const ns1 = team === 1 ? g3s1 + 1 : g3s1, ns2 = team === 2 ? g3s2 + 1 : g3s2;
      setScoringMatch({ ...m, scoreTeam1Game3: ns1, scoreTeam2Game3: ns2, lastScorer: team } as unknown as ApiMatch);
    }
  }
  function scoringSubtractScore(team: 1 | 2) {
    if (!scoringMatch) return;
    scoringDirtyRef.current = true;
    const m = scoringMatch;
    const s1 = m.scoreTeam1 || 0, s2 = m.scoreTeam2 || 0;
    if (!scoringIsTwoGame(m)) {
      const ns1 = team === 1 ? Math.max(0, s1 - 1) : s1;
      const ns2 = team === 2 ? Math.max(0, s2 - 1) : s2;
      setScoringMatch({ ...m, scoreTeam1: ns1, scoreTeam2: ns2 } as unknown as ApiMatch);
      return;
    }
    const g2s1 = m.scoreTeam1Game2 || 0, g2s2 = m.scoreTeam2Game2 || 0;
    const g3s1 = m.scoreTeam1Game3 || 0, g3s2 = m.scoreTeam2Game3 || 0;
    if (scoringCurGame === 1) {
      const ns1 = team === 1 ? Math.max(0, s1 - 1) : s1, ns2 = team === 2 ? Math.max(0, s2 - 1) : s2;
      setScoringMatch({ ...m, scoreTeam1: ns1, scoreTeam2: ns2 } as unknown as ApiMatch);
    } else if (scoringCurGame === 2) {
      const ns1 = team === 1 ? Math.max(0, g2s1 - 1) : g2s1, ns2 = team === 2 ? Math.max(0, g2s2 - 1) : g2s2;
      setScoringMatch({ ...m, scoreTeam1Game2: ns1, scoreTeam2Game2: ns2 } as unknown as ApiMatch);
    } else {
      const ns1 = team === 1 ? Math.max(0, g3s1 - 1) : g3s1, ns2 = team === 2 ? Math.max(0, g3s2 - 1) : g3s2;
      setScoringMatch({ ...m, scoreTeam1Game3: ns1, scoreTeam2Game3: ns2 } as unknown as ApiMatch);
    }
  }
  function scoringSwapTeams() {
    if (!scoringMatch) return;
    const s = scoringMatch;
    const s1 = s.scoreTeam1 || 0, s2 = s.scoreTeam2 || 0;
    const deducedScorer = s1 > s2 ? 1 : s2 > s1 ? 2 : null;
    const liveScorer = (s as unknown as Record<string, unknown>).lastScorer as number | null | undefined;
    const currentScorer = liveScorer ?? deducedScorer;
    const swappedScorer = currentScorer === 1 ? 2 : currentScorer === 2 ? 1 : null;
    const next = {
      ...s,
      team1Player1Id: s.team2Player1Id, team1Player2Id: s.team2Player2Id,
      team2Player1Id: s.team1Player1Id, team2Player2Id: s.team1Player2Id,
      scoreTeam1: s.scoreTeam2, scoreTeam2: s.scoreTeam1,
      scoreTeam1Game2: s.scoreTeam2Game2, scoreTeam2Game2: s.scoreTeam1Game2,
      scoreTeam1Game3: s.scoreTeam2Game3, scoreTeam2Game3: s.scoreTeam1Game3,
    };
    setScoringMatch({ ...next, ...(swappedScorer !== null ? { lastScorer: swappedScorer } : {}) } as unknown as ApiMatch);
    scoringDirtyRef.current = true;
    scoringSwappedRef.current = !scoringSwappedRef.current;
  }
  async function scoringFinishMatch() {
    if (!scoringMatch) return;
    setScoringSaving(true);
    const m = scoringMatch;
    const s1 = m.scoreTeam1 || 0, s2 = m.scoreTeam2 || 0;
    const endedIso = new Date().toISOString();
    const notesStr = scoringGetTimeNotes({ endedAt: endedIso });
    await handleScore(m, s1, s2, Number(scoringCockCount) || 0, m.scoreTeam1Game2 ?? undefined, m.scoreTeam2Game2 ?? undefined, m.scoreTeam1Game3 ?? undefined, m.scoreTeam2Game3 ?? undefined, m.status === "completed", notesStr);
    scoringDirtyRef.current = false;
    setScoringConfirmFinish(false);
    closeScoringScore();
    setScoringSaving(false);
  }
  function scoringFinishGame1() {
    if (!scoringMatch) return;
    const notesStr = scoringGetTimeNotes({ game1Finished: true });
    const next = { ...scoringMatch, notes: notesStr } as ApiMatch;
    setScoringMatch(next);
    scoringSaveToSupabase(next.id, scoringBuildScorePayload(next));
    scoringDirtyRef.current = false;
    setScoringCurGame(2);
  }
  function scoringFinishGame2() {
    if (!scoringMatch) return;
    const notesStr = scoringGetTimeNotes({ game2Finished: true });
    const next = { ...scoringMatch, notes: notesStr } as ApiMatch;
    setScoringMatch(next);
    scoringSaveToSupabase(next.id, scoringBuildScorePayload(next));
    scoringDirtyRef.current = false;
    setScoringCurGame(3);
  }

  async function addFromSuggestion(team1: [string, string], team2: [string, string]) {
    await addMatch({ scheduleId: selId, courtNumber: null, round: draftMatches.length + liveMatches.length + 1, team1Player1Id: team1[0], team1Player2Id: team1[1], team2Player1Id: team2[0], team2Player2Id: team2[1], totalGames: gameMode.startsWith("2") ? 2 : 1, notes: gameMode || undefined, status: "scheduled" });
  }

  const notInvited = members.filter((m) => (m.type === "1" || !m.type) && !invitedIds.includes(m.id) && m.isActive !== false);
  const filteredSearch = searchQ ? notInvited.filter((m) => m.name.toLowerCase().includes(searchQ.toLowerCase())) : notInvited;

  if (!schedulesLoaded || !membersLoaded || !attendancesLoaded || !matchesLoaded || !historyLoaded) return <LoadingSpinner />;

  // --- VIEW: Layar Skor Penuh ---
  if (scoringMatch) {
    if (scoringLoading) return <LoadingSpinner />;
    const m = scoringMatch;
    const isTwoGame = scoringIsTwoGame(m);
    const modeLbl = scoringModeLabel(m);
    const maxScore = modeLbl === "1-42" ? 42 : modeLbl.startsWith("2-15") ? 15 : 30;
    const s1 = m.scoreTeam1 || 0, s2 = m.scoreTeam2 || 0;
    const g2s1 = m.scoreTeam1Game2 || 0, g2s2 = m.scoreTeam2Game2 || 0;
    const g3s1 = m.scoreTeam1Game3 || 0, g3s2 = m.scoreTeam2Game3 || 0;
    const isEditing = m.status === "completed";
    const dispS1 = isTwoGame ? (scoringCurGame === 1 ? s1 : scoringCurGame === 2 ? g2s1 : g3s1) : s1;
    const dispS2 = isTwoGame ? (scoringCurGame === 1 ? s2 : scoringCurGame === 2 ? g2s2 : g3s2) : s2;
    const scoreTarget = isTwoGame ? (modeLbl.startsWith("2-15") ? 15 : 21) : maxScore;
    const g1Won = scoringIsGameWon(s1, s2, m);
    const g2Won = scoringIsGameWon(g2s1, g2s2, m);
    const g1Winner = s1 > s2 ? 1 : s2 > s1 ? 2 : null;
    const g2Winner = g2s1 > g2s2 ? 1 : g2s2 > g2s1 ? 2 : null;
    const splitAfterG2 = isTwoGame && scoringCurGame === 2 && g1Won && g2Won && g1Winner !== null && g2Winner !== null && g1Winner !== g2Winner;
    const ci = (m.courtNumber || 1) - 1;
    const color = courtColors[ci % courtColors.length];
    function fmtDuration(sec: number) {
      const h = Math.floor(sec / 3600), mm = Math.floor((sec % 3600) / 60), ss = sec % 60;
      return h > 0 ? `${h}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}` : `${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
    }

    return (
      <>
        <div className="relative min-h-screen bg-[var(--color-bg)]">
          <div className="relative overflow-hidden bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-primary-hover)] pb-4 pt-4">
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              <div className="absolute -top-16 -left-16 h-48 w-48 rounded-full bg-white/10 blur-3xl" />
              <div className="absolute -bottom-10 -right-10 h-40 w-40 rounded-full bg-white/5 blur-2xl" />
            </div>
            <div className="relative mx-auto flex max-w-lg items-center justify-end gap-2 px-4">
              <div className="flex items-center gap-2 text-sm text-white/80">
                <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-medium backdrop-blur-sm">L{m.courtNumber}</span>
                <span className="text-white/40">·</span>
                <span>R{m.round}</span>
              </div>
            </div>
          </div>
          <div className="relative flex min-h-[calc(100vh-64px)] items-start justify-center p-4 pt-6">
            <div className="w-full max-w-md sm:max-w-lg">
              <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">

                <div className="flex items-center justify-between mb-2">
                  <div className="flex-1 text-right pr-4">
                    <p className="text-lg font-bold text-gray-900 leading-tight">{getName(m.team1Player1Id)}</p>
                    <p className="text-lg font-bold text-gray-900 leading-tight">{getName(m.team1Player2Id)}</p>
                  </div>
                  <div className={`text-5xl font-bold tabular-nums ${dispS1 >= scoreTarget ? "text-green-600" : color.text}`}>{dispS1}</div>
                  <div className="flex flex-col items-center gap-1 px-3">
                    <span className="text-xs text-gray-300 font-bold">VS</span>
                    <button onClick={scoringSwapTeams} className="rounded-lg border border-gray-200 px-2 py-1 text-[10px] text-gray-400 hover:bg-gray-100 hover:text-gray-600" title="Tukar posisi tim">⇄</button>
                  </div>
                  <div className={`text-5xl font-bold tabular-nums ${dispS2 >= scoreTarget ? "text-green-600" : color.text}`}>{dispS2}</div>
                  <div className="flex-1 text-left pl-4">
                    <p className="text-lg font-bold text-gray-900 leading-tight">{getName(m.team2Player1Id)}</p>
                    <p className="text-lg font-bold text-gray-900 leading-tight">{getName(m.team2Player2Id)}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-3 mb-6">
                  {isTwoGame && (
                    <div className="inline-flex items-center gap-1 rounded-full bg-gray-100 p-1">
                      <button onClick={() => setScoringCurGame(1)} className={`rounded-full px-3 py-1 text-xs font-medium ${scoringCurGame === 1 ? "bg-white text-gray-900 shadow-sm" : "text-gray-500"}`}>
                        Game 1{s1 > 0 || s2 > 0 ? ` (${s1}-${s2})` : ""}
                      </button>
                      <button onClick={() => setScoringCurGame(2)} className={`rounded-full px-3 py-1 text-xs font-medium ${scoringCurGame === 2 ? "bg-white text-gray-900 shadow-sm" : "text-gray-500"}`}>
                        Game 2{g2s1 > 0 || g2s2 > 0 ? ` (${g2s1}-${g2s2})` : ""}
                      </button>
                      <button onClick={() => setScoringCurGame(3)} className={`rounded-full px-3 py-1 text-xs font-medium ${scoringCurGame === 3 ? "bg-white text-gray-900 shadow-sm" : "text-gray-500"}`}>
                        Game 3{g3s1 > 0 || g3s2 > 0 ? ` (${g3s1}-${g3s2})` : ""}
                      </button>
                    </div>
                  )}
                  {!isTwoGame && <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600">1 Game {modeLbl === "1-42" ? "42" : "30"}</span>}
                  {scoringStartedAt && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600">
                      <Clock className="h-3 w-3" /> {fmtDuration(Math.floor((scoringNow - scoringStartedAt) / 1000))}
                    </span>
                  )}
                </div>

                <div className="flex justify-center gap-6">
                  <div className="flex flex-col items-center gap-3">
                    <button onClick={() => scoringAddScore(1)} className={`flex h-20 w-20 items-center justify-center rounded-2xl ${color.bg} text-4xl font-bold text-white shadow-lg hover:brightness-110 active:scale-95 transition-all`}>+</button>
                    <button onClick={() => scoringSubtractScore(1)} className="flex h-12 w-20 items-center justify-center rounded-xl border-2 border-gray-200 text-xl font-bold text-gray-500 shadow-sm hover:border-red-300 hover:text-red-500 hover:bg-red-50 active:scale-95 transition-all">-</button>
                  </div>
                  <div className="flex flex-col items-center gap-3">
                    <button onClick={() => scoringAddScore(2)} className={`flex h-20 w-20 items-center justify-center rounded-2xl ${color.bg} text-4xl font-bold text-white shadow-lg hover:brightness-110 active:scale-95 transition-all`}>+</button>
                    <button onClick={() => scoringSubtractScore(2)} className="flex h-12 w-20 items-center justify-center rounded-xl border-2 border-gray-200 text-xl font-bold text-gray-500 shadow-sm hover:border-red-300 hover:text-red-500 hover:bg-red-50 active:scale-95 transition-all">-</button>
                  </div>
                </div>

                <div className="mt-6 space-y-2">
                  {isEditing ? (
                    <button onClick={() => { setScoringFinishAsDraw(false); setScoringConfirmFinish(true); setScoringCockCount(String(m.cockCount ?? 1)); }} className={`w-full rounded-xl ${color.bg} px-6 py-3 text-sm font-semibold text-white shadow-sm hover:brightness-110`}>
                      Simpan Perubahan
                    </button>
                  ) : isTwoGame && scoringCurGame === 1 && g1Won ? (
                    <button onClick={scoringFinishGame1} className="w-full rounded-xl bg-green-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-green-700">
                      Selesai Game 1 ({dispS1}-{dispS2}) → Lanjut Game 2
                    </button>
                  ) : splitAfterG2 ? (
                    <>
                      <button onClick={() => setScoringConfirmGame3(true)} className="w-full rounded-xl bg-green-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-green-700">
                        Lanjut Rubber Game ({dispS1}-{dispS2}) → Game 3
                      </button>
                      <button onClick={() => { setScoringFinishAsDraw(true); setScoringConfirmFinish(true); setScoringCockCount("1"); }} className="w-full rounded-xl border border-gray-300 bg-white px-6 py-3 text-sm font-semibold text-gray-500 shadow-sm hover:bg-gray-50">
                        Selesaikan Seri (Game 1 & 2 Berbeda)
                      </button>
                    </>
                  ) : (
                    <button onClick={() => { setScoringFinishAsDraw(false); setScoringConfirmFinish(true); setScoringCockCount("1"); }} className={`w-full rounded-xl ${color.bg} px-6 py-3 text-sm font-semibold text-white shadow-sm hover:brightness-110`}>
                      Selesaikan Pertandingan
                    </button>
                  )}
                  <button onClick={closeScoringScore} className="w-full rounded-xl border border-gray-200 px-6 py-2.5 text-sm font-medium text-gray-500 shadow-sm hover:bg-gray-50">
                    Kembali
                  </button>
                </div>
              </div>

              {scoringConfirmFinish && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4 backdrop-blur-sm" onClick={() => setScoringConfirmFinish(false)}>
                  <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
                    <h3 className="text-lg font-bold text-gray-900 mb-2">{isEditing ? "Simpan Perubahan?" : scoringFinishAsDraw ? "Selesaikan Sebagai Seri?" : "Selesaikan Pertandingan?"}</h3>
                    <p className="text-sm text-gray-600 mb-4">
                      {scoringFinishAsDraw ? (
                        <>Game 1: {s1} - {s2}  ·  Game 2: {g2s1} - {g2s2}<br/>Pemenang berbeda, hasil dicatat sebagai <b>Seri</b>.</>
                      ) : isTwoGame ? `Game 1: ${s1} - ${s2}  ·  Game 2: ${g2s1} - ${g2s2}${scoringCurGame === 3 || g3s1 > 0 || g3s2 > 0 ? `  ·  Game 3: ${g3s1} - ${g3s2}` : ""}` : `Skor saat ini: ${s1} - ${s2}`}
                    </p>
                    <div className="mb-4 flex items-center justify-center gap-2">
                      <span className="text-sm font-bold text-gray-700">Cock dipakai:</span>
                      <input type="number" value={scoringCockCount} onChange={(e) => setScoringCockCount(e.target.value)} placeholder="1" className="w-16 rounded-lg border border-gray-200 px-2 py-1.5 text-center text-sm font-bold" min={0} />
                    </div>
                    <div className="flex gap-3 justify-end">
                      <button onClick={() => setScoringConfirmFinish(false)} className="rounded-xl border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50">Batal</button>
                      <button disabled={scoringSaving} onClick={() => scoringFinishMatch()} className="inline-flex items-center gap-2 rounded-xl bg-[var(--color-primary)] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[var(--color-primary-hover)] disabled:opacity-50">{scoringSaving ? <><Loader2 className="h-4 w-4 animate-spin" /> Menyimpan...</> : isEditing ? "Yakin, Simpan" : scoringFinishAsDraw ? "Yakin, Seri" : "Yakin, Selesai"}</button>
                    </div>
                  </div>
                </div>
              )}
              {scoringConfirmGame3 && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4 backdrop-blur-sm" onClick={() => setScoringConfirmGame3(false)}>
                  <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
                    <h3 className="text-lg font-bold text-gray-900 mb-2">Lanjut Game ke 3?</h3>
                    <p className="text-sm text-gray-600 mb-4">
                      Game 1: {s1} - {s2}  ·  Game 2: {g2s1} - {g2s2}
                      <br/>Pemenang berbeda ({s1 > s2 ? 1 : 2}-{g2s1 > g2s2 ? 1 : 2}), ada rubber game.
                    </p>
                    <div className="flex gap-3 justify-end">
                      <button onClick={() => setScoringConfirmGame3(false)} className="rounded-xl border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50">Tidak</button>
                      <button onClick={() => { setScoringConfirmGame3(false); scoringFinishGame2(); }} className="rounded-xl bg-green-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-green-700">Ya, Lanjut</button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </>
    );
  }

  return (
    <div className="relative min-h-screen bg-[var(--color-bg)]">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -top-20 -left-20 h-72 w-72 rounded-full bg-[var(--color-primary)]/5 blur-3xl" />
        <div className="absolute -bottom-20 -right-20 h-80 w-80 rounded-full bg-[var(--color-primary)]/5 blur-3xl" />
        <div className="absolute top-1/3 right-10 h-32 w-32 rounded-full bg-[var(--color-primary)]/3 blur-2xl" />
      </div>
      <div className="relative mx-auto max-w-6xl">
      <div className="mb-6 flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">🏸 Mabar</h1>
          <p className="mt-0.5 text-sm text-gray-500">{schedule ? `${schedule.title} — ${schedule.location || ""} ${schedule.startTime ? schedule.startTime.slice(0,5) : ""}` : "Tidak ada jadwal hari ini"}</p>
        </div>
        <button onClick={refreshAll} disabled={refreshing} className="flex shrink-0 items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-600 shadow-sm hover:bg-gray-50 disabled:opacity-60">
          <Loader2 className={refreshing ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
          {refreshing ? "Memuat..." : "Refresh"}
        </button>
      </div>

      {noSchedule ? (
        <div className="rounded-2xl border border-gray-200 bg-white px-6 py-16 text-center shadow-sm">
          <Play className="mx-auto h-10 w-10 text-gray-300" />
          <p className="mt-3 text-sm text-gray-500">Belum ada jadwal mabar hari ini</p>
          <p className="text-xs text-gray-400">Buat jadwal dulu di menu Jadwal</p>
        </div>
      ) : (
        <>
          {/* Dashboard - Redesigned */}
          <div className="mb-6 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
            {/* Stats Row */}
            <div className="grid grid-cols-3 gap-3 mb-4">
              <div className="rounded-xl border border-gray-100 bg-white p-3 text-center">
                <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-green-100">
                  <Users className="h-5 w-5 text-green-600" />
                </div>
                <p className="text-xs text-gray-500">Hadir</p>
                <p className="text-2xl font-bold text-green-600">{hadirIds.length}</p>
              </div>
              <div className="rounded-xl border border-gray-100 bg-white p-3 text-center">
                <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-blue-100">
                  <Users className="h-5 w-5 text-blue-600" />
                </div>
                <p className="text-xs text-gray-500">Antrian</p>
                <p className="text-2xl font-bold text-blue-600">{draftMatches.length + liveMatches.length}</p>
              </div>
              <div className="rounded-xl border border-gray-100 bg-white p-3 text-center">
                <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-red-100">
                  <Check className="h-5 w-5 text-red-600" />
                </div>
                <p className="text-xs text-gray-500">Selesai</p>
                <p className="text-2xl font-bold text-red-600">{doneMatches.length}</p>
              </div>
            </div>
            {/* Mode Selector */}
            <div className="mb-4 flex items-center gap-2">
              <label className="text-xs font-medium text-gray-500">Mode</label>
              <select value={gameMode} onChange={(e) => saveGameMode(e.target.value)}
                className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs shadow-sm focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/10">
                <option value="" disabled>Pilih dulu</option>
                <option value="1-30">1G 30</option>
                <option value="1-42">1G 42</option>
                <option value="2-21">2G 21</option>
                <option value="2-15">2G 15</option>
              </select>
            </div>

            {/* Action Buttons Row */}
            <div className="grid grid-cols-4 gap-2 mb-3">
              <button onClick={() => setShowAbsen(true)} className="flex flex-col items-center gap-1 rounded-xl bg-blue-500 p-3 text-white transition-all hover:bg-blue-600">
                <Check className="h-5 w-5" />
                <span className="text-xs font-medium">Absen</span>
              </button>
              <button onClick={() => setShowSearch(!showSearch)} className="flex flex-col items-center gap-1 rounded-xl border border-gray-200 bg-white p-3 text-gray-700 transition-all hover:bg-gray-50">
                <UserPlus className="h-5 w-5" />
                <span className="text-xs font-medium">Tambah</span>
              </button>
              <button onClick={() => setShowStats(true)} className="flex flex-col items-center gap-1 rounded-xl border border-gray-200 bg-white p-3 text-gray-700 transition-all hover:bg-gray-50">
                <Shuffle className="h-5 w-5" />
                <span className="text-xs font-medium">Rotasi</span>
              </button>
              <button onClick={() => setShowReferensi(true)} className="flex flex-col items-center gap-1 rounded-xl border border-gray-200 bg-white p-3 text-gray-700 transition-all hover:bg-gray-50">
                <ListChecks className="h-5 w-5" />
                <span className="text-xs font-medium">Referensi</span>
              </button>
            </div>

            {/* Bottom Action Buttons */}
            <div className="grid grid-cols-2 gap-2">
              {schedule?.status !== "completed" && (
                <button onClick={handleSelesai} className="flex items-center justify-center gap-1.5 rounded-xl bg-[var(--color-primary)] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:bg-[var(--color-primary-hover)]">
                  <Check className="h-4 w-4" /> Selesai
                </button>
              )}
              <a href="/riwayat" className="flex items-center justify-center gap-1.5 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 transition-all hover:bg-gray-50">
                <Clock className="h-4 w-4" /> Riwayat
              </a>
            </div>

            {showSearch && (
              <div className="mt-4">
                <div className="flex items-center gap-2">
                  <input value={searchQ} onChange={(e) => setSearchQ(e.target.value)} placeholder="Cari anggota..." className="w-full rounded-xl border border-gray-200 px-4 py-2.5 text-sm shadow-sm focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/10" />
                  <button onClick={() => { setShowSearch(false); setSearchQ(""); }} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-gray-200 text-gray-400 transition-colors hover:bg-gray-50 hover:text-gray-600" title="Tutup"><XIcon className="h-4 w-4" /></button>
                </div>
                {filteredSearch.length > 0 && (
                  <div className="mt-2 max-h-48 overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-sm">
                    {filteredSearch.map((m) => (
                      <button key={m.id} onClick={() => addPeserta(m.id)} className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-gray-700 hover:bg-[var(--color-bg)] text-left">
                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--color-primary-light)] text-xs font-bold text-[var(--color-primary)]">{m.name[0]}</span>
                        <div><p className="font-medium">{m.name}</p><p className="text-xs text-gray-400">Kelas {m.class}</p></div>
                      </button>
                    ))}
                  </div>
                )}
                {filteredSearch.length === 0 && <p className="mt-2 text-xs text-gray-400">Anggota tidak ditemukan atau sudah diundang</p>}
              </div>
            )}
          </div>

          <div className="space-y-6">
            {/* Antrian */}
            <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="flex items-center gap-2 text-base font-bold text-gray-900"><ListChecks className="h-4 w-4 text-[var(--color-primary)]" /> Antrian</h3>
                  <div className="flex items-center gap-2">
                    <button onClick={() => setShowGroups(true)} disabled={invitedIds.length === 0} className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-xs font-semibold text-gray-700 shadow-sm transition-all hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"><Users className="h-3.5 w-3.5" /> Bagi Kelompok {groups.length > 0 && <span className="ml-1 rounded-full bg-[var(--color-primary-light)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--color-primary)]">{groups.length}</span>}</button>
                    <button onClick={() => setShowCreate(true)} disabled={!gameMode} className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--color-primary)] px-4 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:bg-[var(--color-primary-hover)] disabled:opacity-50 disabled:cursor-not-allowed"><Plus className="h-3.5 w-3.5" /> Draft</button>
                  </div>
                </div>
                {groups.length > 0 && (
                  <div className="mb-3 flex flex-wrap gap-2">
                    {groups.map((g) => {
                      const hadirInGroup = g.memberIds.filter((id) => hadirIds.includes(id)).length;
                      return <span key={g.id} className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-gray-50 px-2.5 py-1 text-xs font-medium text-gray-600">{g.name}: <span className="font-bold text-gray-900">{hadirInGroup}/{g.memberIds.length}</span> <span className="text-[10px] text-gray-400">hadir</span></span>;
                    })}
                  </div>
                )}
                {draftMatches.length === 0 ? (
                  <p className="text-sm text-gray-400 py-3 text-center">Belum ada draft pertandingan. Buat draft, lalu assign ke lapangan.</p>
                ) : (
                  <div className="space-y-2">
                    {draftMatches.map((m) => (
                      <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-gray-300 bg-gray-50/50 px-4 py-3">
                        <div className="text-sm">
                          <span className="font-medium text-gray-900">{getName(m.team1Player1Id)} + {getName(m.team1Player2Id)}</span>
                          <span className="mx-2 text-gray-300">vs</span>
                          <span className="font-medium text-gray-900">{getName(m.team2Player1Id)} + {getName(m.team2Player2Id)}</span>
                           <span className="ml-2 text-xs text-gray-400">R{m.round} · {(m.notes && ["1-30","1-42","2-21","2-15"].includes(m.notes)) ? m.notes : `${m.totalGames}G`}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          {assignCourtFor === m.id ? (
                            <div className="flex items-center gap-1">
                              {courts.map((c, ci) => (
                                <button key={ci} onClick={() => assignCourt(m.id, ci)} className="rounded-lg bg-[var(--color-primary)] px-2.5 py-1 text-xs font-medium text-white hover:bg-[var(--color-primary-hover)]">{c.name}</button>
                              ))}
                              <button onClick={() => setAssignCourtFor(null)} className="rounded-lg border border-gray-200 px-2 py-1 text-xs text-gray-500 hover:bg-gray-100">X</button>
                            </div>
                          ) : (
                            courts.length > 0 && <button onClick={() => setAssignCourtFor(m.id)} className="rounded-lg bg-[var(--color-primary-light)] px-3 py-1 text-xs font-medium text-[var(--color-primary)] hover:bg-[var(--color-primary-lighter)]">Assign</button>
                          )}
                          <button onClick={() => { setEditMatch(m); setShowCreate(true); }} className="rounded-lg p-1 text-gray-400 hover:bg-blue-50 hover:text-blue-600"><Pencil className="h-3.5 w-3.5" /></button>
                          <button onClick={() => removeMatch(m.id)} className="rounded-lg p-1 text-gray-400 hover:bg-red-50 hover:text-red-600"><XIcon className="h-3.5 w-3.5" /></button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Lapangan */}
              {courts.length > 0 && (
                <div className="grid gap-6 sm:grid-cols-2">
                {courts.map((court, ci) => {
                const cMatches = liveMatches.filter((m) => m.courtNumber === ci + 1);
                const cDone = scheduleMatches.filter((m) => m.courtNumber === ci + 1 && m.status === "completed").length;
                const color = courtColors[ci % courtColors.length];
                const hasLive = cMatches.some((m) => (m.scoreTeam1 || 0) + (m.scoreTeam2 || 0) > 0);
                return (
                  <div key={ci} className={`group relative overflow-hidden rounded-2xl border bg-white p-5 shadow-sm transition-all hover:shadow-md sm:p-6 ${hasLive ? `${color.border} border-2` : "border-gray-200"}`}>
                    {hasLive && (
                      <div className={`absolute -top-1 -right-1 flex h-10 w-10 items-center justify-center rounded-bl-2xl ${color.bg}`}>
                        <Star className="h-4 w-4 text-white" fill="white" />
                      </div>
                    )}
                    <div className="flex items-start gap-4">
                      <div className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl ${color.bg}`}>
                        <CourtIcon size={40} color="white" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <h3 className="text-lg font-bold text-gray-900">{court.name}</h3>
                        <div className="mt-1 flex items-center gap-1.5 text-sm text-gray-500">
                          <Clock className="h-3.5 w-3.5" />
                          <span>{court.startTime.slice(0,5)} - {court.endTime.slice(0,5)}</span>
                        </div>
                        {hasLive ? (
                          <span className={`mt-2 inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${color.liveBadge}`}>
                            <Radio className="h-3 w-3" /> LIVE
                          </span>
                        ) : cDone > 0 ? (
                          <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600">SELESAI</span>
                        ) : (
                          <span className={`mt-2 inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium ${color.badge}`}>
                            <Timer className={`h-3 w-3 ${color.badgeIcon}`} /> Belum Dimulai
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="mt-4 max-h-[240px] space-y-2 overflow-y-auto pr-1">
                  {cMatches.length === 0 ? (
                    <p className="text-sm text-gray-400 py-2 text-center">Lapangan kosong</p>
                  ) : (
                    [...cMatches]
                      .sort((a, b) => a.round - b.round)
                      .map((m, mi) => (
                        <MatchCard key={m.id} match={m} getName={getName} isActive={mi === 0} scoringLocked={scoringByCourt[ci] !== null && scoringByCourt[ci] !== m.id} onOpenScore={() => openScoringScore(m)} onFinish={() => handleFinish(m.id)} onDelete={() => removeMatch(m.id)} onEdit={() => { setEditMatch(m); setShowCreate(true); }} />
                      ))
                  )}
                </div>
                    <div className="mt-4 flex items-center justify-between border-t border-gray-100 pt-3">
                      <div className={`flex items-center gap-2 text-sm font-medium ${hasLive ? color.text : "text-gray-500"}`}>
                        <Swords className={`h-4 w-4 ${hasLive ? "" : "text-gray-400"}`} />
                        {cMatches.length} pertandingan · {cDone} selesai
                      </div>
                    </div>
                  </div>
                );
              })}
              </div>
              )}

          </div>
        </>
      )}

      {showCreate && (
        <CreateMatchForm
          editMatch={editMatch}
          hadir={members.filter((m) => hadirIds.includes(m.id))}
          groups={groups}
          pairMode={pairMode}
          onPairMode={setPairMode}
          classes={uniqueClasses}
          gameMode={gameMode}
          playerMatchCounts={playerMatchCounts}
          onSubmit={handleCreate}
          onClose={() => { setShowCreate(false); setEditMatch(null); }}
        />
      )}
      {showStats && (
        <StatsModal
          members={members}
          playerMatchCounts={playerMatchCounts}
          invitedIds={invitedIds}
          hadirIds={hadirIds}
          onClose={() => setShowStats(false)}
        />
      )}
      {showAbsen && (
        <AttendanceModal
          members={members}
          attendances={atts}
          selId={selId}
          batchAtt={batchAtt}
          onClose={() => setShowAbsen(false)}
        />
      )}
      {showReferensi && (
        <ReferensiModal
          hadir={hadirIds.map((id) => members.find((m) => m.id === id)).filter((m): m is ApiMember => !!m)}
          takenIds={activeMatchIds}
          matchCounts={playerMatchCounts}
          gameMode={gameMode}
          onAdd={addFromSuggestion}
          onClose={() => setShowReferensi(false)}
        />
      )}
      {showGroups && (
        <GroupSplitModal
          members={members}
          invitedIds={invitedIds}
          initialGroups={groups}
          onSave={(g) => { setGroups(g); setShowGroups(false); }}
          onClose={() => setShowGroups(false)}
        />
      )}
    </div>
    </div>
  );
}

function MatchCard({ match, getName, isActive, onOpenScore, onDelete, onFinish, onEdit, scoringLocked }: {
  match: ApiMatch; getName: (id: string) => string; isActive?: boolean; onOpenScore: () => void; onDelete: () => void; onFinish: () => void; onEdit: () => void; scoringLocked?: boolean;
}) {
  const team1Won = match.winnerTeam === 1; const team2Won = match.winnerTeam === 2;
  const isTwoGames = match.totalGames === 2;
  const modeLabel: Record<string, string> = { "1-30": "1G 30", "1-42": "1G 42", "2-21": "2G 21", "2-15": "2G 15" };
  const gameMode = match.notes && modeLabel[match.notes] ? match.notes : (isTwoGames ? "2-21" : "1-30");
  const hasG3 = (match.scoreTeam1Game3 || 0) > 0 || (match.scoreTeam2Game3 || 0) > 0;

  return (
    <div className={`rounded-lg p-3 ${isActive ? "border-2 border-[var(--color-primary)] bg-[var(--color-primary-light)]/40" : "border border-gray-100"}`}>
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-gray-400">R{match.round}</span>
          <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-500">{modeLabel[gameMode]}</span>
          {isActive && match.status === "scheduled" && (
            <span className="rounded bg-[var(--color-primary)] px-1.5 py-0.5 text-[10px] font-bold text-white">MAIN</span>
          )}
        </div>
        {match.status === "scheduled" && (
          <div className="flex items-center gap-1">
            {(match.scoreTeam1 || 0) === 0 && (match.scoreTeam2 || 0) === 0 && (
              <button onClick={onEdit} className="rounded-lg border border-gray-200 px-2.5 py-1 text-[10px] font-medium hover:bg-gray-50">Edit Pemain</button>
            )}
            <button onClick={onOpenScore} disabled={scoringLocked} title={scoringLocked ? "Match lain di lapangan ini sedang di-input skor" : undefined} className="rounded-lg border border-gray-200 px-2.5 py-1 text-[10px] font-medium hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50">Input Skor</button>
            <button onClick={onFinish} className="rounded-lg bg-green-100 px-2.5 py-1 text-[10px] font-medium text-green-700 hover:bg-green-200">Selesai</button>
          </div>
        )}
        {match.status === "completed" && (
          <span className="text-xs font-bold text-[var(--color-primary)]">
            {match.winnerTeam !== null
              ? `${match.scoreTeam1}-${match.scoreTeam2}${isTwoGames && match.scoreTeam1Game2 !== null ? `, ${match.scoreTeam1Game2}-${match.scoreTeam2Game2}` : ""}${hasG3 ? `, ${match.scoreTeam1Game3}-${match.scoreTeam2Game3}` : ""}`
              : "SERI"}
          </span>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2 text-center text-sm">
        <div className={`rounded-lg border-2 p-2 ${team1Won ? "border-[var(--color-primary)] bg-[var(--color-primary-light)]" : "border-gray-100"}`}>
          <p className="font-medium">{getName(match.team1Player1Id)}</p>
          <p className="text-xs text-gray-400">+</p>
          <p className="font-medium">{getName(match.team1Player2Id)}</p>
          {team1Won && <span className="mt-0.5 inline-block rounded-full bg-[var(--color-primary)] px-2 py-0.5 text-[10px] font-bold text-white">MENANG</span>}
        </div>
        <div className={`rounded-lg border-2 p-2 ${team2Won ? "border-[var(--color-primary)] bg-[var(--color-primary-light)]" : "border-gray-100"}`}>
          <p className="font-medium">{getName(match.team2Player1Id)}</p>
          <p className="text-xs text-gray-400">+</p>
          <p className="font-medium">{getName(match.team2Player2Id)}</p>
          {team2Won && <span className="mt-0.5 inline-block rounded-full bg-[var(--color-primary)] px-2 py-0.5 text-[10px] font-bold text-white">MENANG</span>}
        </div>
      </div>
    </div>
  );
}

function AttendanceModal({ members, attendances: atts, selId, batchAtt, onClose }: {
  members: ApiMember[]; attendances: ApiAttendance[]; selId: string;
  batchAtt: (d: Record<string, unknown>) => Promise<ApiAttendance[]>;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const [selected, setSelected] = useState<Set<string>>(() =>
    new Set(atts.filter((a) => a.status === "hadir").map((a) => a.memberId).filter((x): x is string => Boolean(x)))
  );
  const touchedRef = useRef<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [searchAbsen, setSearchAbsen] = useState("");

  useEffect(() => {
    setSelected((prev) => {
      const next = new Set(prev);
      let changed = false;
      atts.forEach((a) => {
        if (!a.memberId) return;
        if (touchedRef.current.has(a.memberId)) return;
        const shouldCheck = a.status === "hadir";
        if (shouldCheck && !next.has(a.memberId)) { next.add(a.memberId); changed = true; }
        else if (!shouldCheck && next.has(a.memberId)) { next.delete(a.memberId); changed = true; }
      });
      return changed ? next : prev;
    });
  }, [atts]);

  const hadirCount = selected.size;
  const totalCount = atts.length;

  const uniqueAtts = useMemo(() => {
    const map = new Map<string, ApiAttendance>();
    for (const a of atts) {
      if (!a.memberId) continue;
      const prev = map.get(a.memberId);
      if (!prev) map.set(a.memberId, a);
      else {
        const rank = (s: string) => (s === "hadir" ? 2 : s === "undangan" ? 1 : 0);
        if (rank(a.status) > rank(prev.status)) map.set(a.memberId, a);
      }
    }
    return Array.from(map.values());
  }, [atts]);
  const filtered = searchAbsen
    ? uniqueAtts.filter((a) => {
        const m = members.find((x) => x.id === a.memberId);
        return m?.name.toLowerCase().includes(searchAbsen.toLowerCase());
      })
    : uniqueAtts;

  function toggle(memberId: string) {
    touchedRef.current.add(memberId);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(memberId)) next.delete(memberId);
      else next.add(memberId);
      return next;
    });
  }

  async function handleSave() {
    setSaving(true);
    try {
      const changes: { memberId: string; status: string }[] = [];
      for (const att of atts) {
        if (!att.memberId) continue;
        if (selected.has(att.memberId)) {
          if (att.status !== "hadir") changes.push({ memberId: att.memberId, status: "hadir" });
        } else {
          if (att.status === "hadir") changes.push({ memberId: att.memberId, status: "undangan" });
        }
      }
      for (const memberId of selected) {
        if (!atts.find((a) => a.memberId === memberId)) {
          changes.push({ memberId, status: "hadir" });
        }
      }
      if (changes.length > 0) {
        await batchAtt({ scheduleId: selId, attendances: changes });
      }
      touchedRef.current.clear();
      toast("success", "Absensi berhasil disimpan");
      onClose();
    } catch {
      toast("error", "Gagal menyimpan absensi");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4 backdrop-blur-sm">
      <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <h2 className="text-lg font-bold text-gray-900">Absensi</h2>
          <button onClick={onClose} disabled={saving} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100"><XIcon className="h-5 w-5" /></button>
        </div>
        <div className="flex gap-4 border-b border-gray-100 px-6 py-3 text-sm">
          <span className="font-medium text-[var(--color-primary)]">✅ Hadir {hadirCount}</span>
          <span className="font-medium text-gray-400">⏳ Total {totalCount}</span>
        </div>
        <div className="px-4 pt-3">
          <input value={searchAbsen} onChange={(e) => setSearchAbsen(e.target.value)} placeholder="Cari anggota..." disabled={saving} className="w-full rounded-xl border border-gray-200 px-4 py-2 text-sm shadow-sm focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/10 disabled:opacity-50" />
        </div>
        <div className="flex-1 space-y-1 overflow-y-auto p-4">
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-sm text-gray-500">{searchAbsen ? "Anggota tidak ditemukan" : "Belum ada peserta."}</p>
          ) : filtered.map((att) => {
            const m = members.find((x) => x.id === att.memberId);
            const memberId = att.memberId;
            if (!m || !memberId) return null;
            const checked = selected.has(memberId);
            return (
              <label key={att.id} className={`flex cursor-pointer items-center justify-between rounded-xl px-4 py-3 transition-colors ${saving ? "" : "hover:bg-gray-50"}`}>
                <div className="flex items-center gap-3">
                  <input type="checkbox" checked={checked} disabled={saving} onChange={() => toggle(memberId)}
                    className="h-5 w-5 rounded border-gray-300 text-[var(--color-primary)] focus:ring-[var(--color-primary)] disabled:opacity-50" />
                  <span className="text-sm font-medium text-gray-900">{m.name} <span className="text-xs text-gray-400">{m.class}</span></span>
                </div>
                {att.status === "undangan" && !checked && <span className="text-[10px] text-gray-400">undangan</span>}
              </label>
            );
          })}
        </div>
        <div className="border-t border-gray-100 px-6 py-4">
          <button onClick={handleSave} disabled={saving}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--color-primary)] px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[var(--color-primary-hover)] disabled:opacity-50">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {saving ? "Menyimpan..." : "Simpan"}
          </button>
        </div>
      </div>
    </div>
  );
}

function StatsModal({ members, playerMatchCounts, invitedIds, hadirIds, onClose }: {
  members: ApiMember[]; playerMatchCounts: Map<string, number>; invitedIds: string[]; hadirIds: string[]; onClose: () => void;
}) {
  const sorted = useMemo(() =>
    (invitedIds.map((id) => members.find((m) => m.id === id))
      .filter(Boolean) as ApiMember[])
      .sort((a, b) => (playerMatchCounts.get(a.id) || 0) - (playerMatchCounts.get(b.id) || 0)),
  [members, playerMatchCounts, invitedIds]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <h2 className="text-lg font-bold text-gray-900">Rotasi Pemain</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100"><XIcon className="h-5 w-5" /></button>
        </div>
        <div className="max-h-96 overflow-y-auto p-6">
          <div className="space-y-1">
            {sorted.map((m, i) => {
              const count = playerMatchCounts.get(m.id) || 0;
              const isHadir = hadirIds.includes(m.id);
              return (
                <div key={m.id} className={`flex items-center justify-between rounded-xl px-4 py-3 ${i < 3 ? "bg-amber-50" : ""}`}>
                  <div className="flex items-center gap-3">
                    <span className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${isHadir ? "bg-[var(--color-primary-light)] text-[var(--color-primary)]" : "bg-gray-100 text-gray-400"}`}>{m.name[0]}</span>
                    <div>
                      <p className="text-sm font-medium text-gray-900">{m.name}</p>
                      <p className="text-xs text-gray-400">Kelas {m.class}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`text-sm font-bold ${count === 0 ? "text-red-500" : count <= 2 ? "text-amber-500" : "text-[var(--color-primary)]"}`}>{count}x</span>
                    <span className={`h-2 w-2 rounded-full ${isHadir ? "bg-[var(--color-primary)]" : "bg-gray-300"}`} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <div className="border-t border-gray-100 px-6 py-4">
          <p className="text-xs text-gray-400">Urut dari yang paling sedikit main. Titik hijau = hadir.</p>
        </div>
      </div>
    </div>
  );
}

const classBadgeStyle: Record<string, string> = {
  A: "bg-red-100 text-red-700", B: "bg-orange-100 text-orange-700",
  C: "bg-amber-100 text-amber-700", D: "bg-green-100 text-green-700",
  E: "bg-blue-100 text-blue-700", F: "bg-purple-100 text-purple-700",
};

function PlayerSelect({ players, selectedId, onSelect, placeholder, playerMatchCounts }: {
  players: ApiMember[]; selectedId: string | null; onSelect: (id: string) => void;
  placeholder: string; playerMatchCounts: Map<string, number>;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selected = players.find((p) => p.id === selectedId);
  const filtered = query
    ? players.filter((p) => p.name.toLowerCase().includes(query.toLowerCase()) || (p.class || "").toLowerCase().includes(query.toLowerCase()))
    : players;
  return (
    <div className="relative">
      <button type="button" onClick={() => { setOpen(!open); setQuery(""); }}
        className="w-full overflow-hidden rounded-lg border border-gray-200 px-4 py-3 text-base text-left focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/10">
        {selected ? <span className="truncate block font-medium">{selected.name}</span> : <span className="text-gray-400">{placeholder}</span>}
      </button>
      {open && (
        <div className="mt-1 rounded-xl border border-gray-200 bg-white shadow-lg">
          <input value={query} onChange={(e) => setQuery(e.target.value)} autoFocus placeholder="Ketik untuk cari..."
            className="w-full rounded-t-xl border-b border-gray-200 px-4 py-2.5 text-base focus:outline-none" />
          <div className="max-h-44 overflow-y-auto">
            {filtered.map((p) => {
              const count = playerMatchCounts.get(p.id) || 0;
              return (
                <button key={p.id} type="button" onClick={() => { onSelect(p.id); setOpen(false); setQuery(""); }}
                  className="flex w-full items-center gap-2 px-4 py-2.5 text-base transition-colors hover:bg-[var(--color-primary-light)]">
                  <span className="flex-1 truncate text-left font-medium">{p.name}</span>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${classBadgeStyle[p.class] || "bg-gray-100 text-gray-600"}`}>{p.class}</span>
                  <span className="w-8 shrink-0 text-right text-sm text-gray-400">({count})</span>
                </button>
              );
            })}
            {filtered.length === 0 && <p className="px-4 py-3 text-center text-xs text-gray-400">Tidak ditemukan</p>}
          </div>
        </div>
      )}
    </div>
  );
}

function CreateMatchForm({ hadir, groups, pairMode, onPairMode, classes, editMatch, gameMode, playerMatchCounts, onSubmit, onClose }: {
  hadir: ApiMember[]; groups: Group[]; pairMode: "all" | string; onPairMode: (v: "all" | string) => void; classes: string[];
  editMatch: ApiMatch | null; gameMode: string; playerMatchCounts: Map<string, number>;
  onSubmit: (d: { team1: [string, string]; team2: [string, string]; totalGames: number; notes?: string }) => Promise<void>; onClose: () => void;
}) {
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const totalGames = gameMode.startsWith("2") ? 2 : 1;
  const [groupId, setGroupId] = useState<string>("all");
  const [team1, setTeam1] = useState<[string | null, string | null]>([editMatch?.team1Player1Id || null, editMatch?.team1Player2Id || null]);
  const [team2, setTeam2] = useState<[string | null, string | null]>([editMatch?.team2Player1Id || null, editMatch?.team2Player2Id || null]);
  const selected = [team1[0], team1[1], team2[0], team2[1]].filter(Boolean) as string[];

  const filteredHadir = useMemo(() => {
    let base = hadir;
    if (groupId !== "all" && groups.length > 0) {
      const g = groups.find((x) => x.id === groupId);
      if (g) base = base.filter((m) => g.memberIds.includes(m.id));
    }
    const f = pairMode === "all" ? base : base.filter((m) => m.class === pairMode);
    return [...f].sort((a, b) => (playerMatchCounts.get(a.id) || 0) - (playerMatchCounts.get(b.id) || 0));
  }, [hadir, groups, groupId, pairMode, playerMatchCounts]);
  const groupedByClass = useMemo(() => {
    const g: Record<string, ApiMember[]> = {};
    filteredHadir.forEach((m) => { const c = m.class || "X"; if (!g[c]) g[c] = []; g[c].push(m); });
    return g;
  }, [filteredHadir]);

  function pairByClass() {
    const pairs: { team1: [string, string]; team2: [string, string] }[] = [];
    for (const cls of Object.keys(groupedByClass)) {
      const g = groupedByClass[cls];
      for (let i = 0; i + 3 < g.length; i += 4) {
        pairs.push({ team1: [g[i].id, g[i + 1].id], team2: [g[i + 2].id, g[i + 3].id] });
      }
    }
    if (pairs.length > 0) {
      setTeam1([pairs[0].team1[0], pairs[0].team1[1]]);
      setTeam2([pairs[0].team2[0], pairs[0].team2[1]]);
    }
  }

  function selectP1(which: 1 | 2, slot: 0 | 1, id: string) {
    if (which === 1) { const t: [string | null, string | null] = [...team1]; t[slot] = id; setTeam1(t); }
    else { const t: [string | null, string | null] = [...team2]; t[slot] = id; setTeam2(t); }
  }

  const allPlayers = useMemo(() => filteredHadir, [filteredHadir]);

  function getAvailable(slotTeam: typeof team1, slotIdx: 0 | 1): ApiMember[] {
    return allPlayers.filter((p) => !selected.includes(p.id) || p.id === slotTeam[slotIdx]);
  }


  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4 py-4 backdrop-blur-sm overflow-y-auto">
      <div className="w-full max-w-lg self-center rounded-2xl bg-white shadow-2xl my-auto">
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <h2 className="text-lg font-bold text-gray-900">{editMatch ? "Edit Pertandingan" : "Draft Pertandingan"}</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100"><XIcon className="h-5 w-5" /></button>
        </div>
        <form onSubmit={async (e) => {
          e.preventDefault();
          if (!team1[0] || !team1[1] || !team2[0] || !team2[1] || saving) return;
          setSaving(true);
          try {
            await onSubmit({ team1: [team1[0]!, team1[1]!], team2: [team2[0]!, team2[1]!], totalGames, notes: gameMode });
            toast("success", "Draft berhasil disimpan");
            onClose();
          } catch {
            toast("error", "Gagal menyimpan draft");
            setSaving(false);
          }
        }} className="space-y-4 p-6">
          {groups.length > 0 && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Kelompok</label>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setGroupId("all")} className={`rounded-xl px-4 py-2 text-xs font-medium transition-all ${groupId === "all" ? "bg-[var(--color-primary)] text-white shadow-sm" : "border border-gray-200 text-gray-600 hover:bg-gray-50"}`}>All ({hadir.length})</button>
                {groups.map((g) => {
                  const cnt = hadir.filter((m) => g.memberIds.includes(m.id)).length;
                  return <button key={g.id} type="button" onClick={() => setGroupId(g.id)} className={`rounded-xl px-4 py-2 text-xs font-medium transition-all ${groupId === g.id ? "bg-[var(--color-primary)] text-white shadow-sm" : "border border-gray-200 text-gray-600 hover:bg-gray-50"}`}>{g.name} ({cnt})</button>;
                })}
              </div>
              <p className="mt-1 text-[11px] text-gray-400">Pilih kelompok → daftar pemain hanya dari kelompok itu (yang sudah hadir). All = semua hadir.</p>
            </div>
          )}
          {/* Pair Mode */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">Mode Pairing</label>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => onPairMode("all")} className={`rounded-xl px-4 py-2 text-xs font-medium transition-all ${pairMode === "all" ? "bg-[var(--color-primary)] text-white shadow-sm" : "border border-gray-200 text-gray-600 hover:bg-gray-50"}`}>All Class</button>
              {classes.map((c) => (
                <button key={c} type="button" onClick={() => onPairMode(c)} className={`rounded-xl px-4 py-2 text-xs font-medium transition-all ${pairMode === c ? "bg-[var(--color-primary)] text-white shadow-sm" : "border border-gray-200 text-gray-600 hover:bg-gray-50"}`}>Kelas {c}</button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-sm text-gray-500">Mode: <span className="font-semibold text-gray-700">{gameMode.startsWith("2-15") ? "2 Game 15 Poin" : gameMode.startsWith("2") ? "2 Game 21 Poin" : gameMode === "1-42" ? "1 Game 42 Poin" : "1 Game 30 Poin"}</span></span>
            <button type="button" onClick={pairByClass} disabled={filteredHadir.length < 4 || !gameMode} className="rounded-xl border border-dashed border-gray-300 px-4 py-2.5 text-sm text-gray-500 hover:border-[var(--color-primary)] hover:text-[var(--color-primary)] disabled:opacity-50 whitespace-nowrap">Pair by Class</button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[{ label: "Tim 1", team: team1, t: 1 as const }, { label: "Tim 2", team: team2, t: 2 as const }].map(({ label, team, t }) => (
              <div key={label} className="rounded-xl border border-gray-200 p-4">
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-gray-500">{label}</p>
                <div className="space-y-2">
                  <PlayerSelect players={getAvailable(team, 0)} selectedId={team[0]} onSelect={(id) => selectP1(t, 0, id)} placeholder="Pemain 1" playerMatchCounts={playerMatchCounts} />
                  <PlayerSelect players={getAvailable(team, 1)} selectedId={team[1]} onSelect={(id) => selectP1(t, 1, id)} placeholder="Pemain 2" playerMatchCounts={playerMatchCounts} />
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-3 pt-2 pb-2">
            <button type="button" onClick={onClose} className="rounded-xl border border-gray-200 px-5 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50">Batal</button>
            <button type="submit" disabled={!team1[0] || !team1[1] || !team2[0] || !team2[1] || saving} className="rounded-xl bg-[var(--color-primary)] px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[var(--color-primary-hover)] disabled:opacity-50">{saving ? "Menyimpan..." : editMatch ? "Simpan" : "Buat Draft"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ReferensiModal({ hadir, takenIds, matchCounts, gameMode, onAdd, onClose }: {
  hadir: ApiMember[]; takenIds: Set<string>; matchCounts: Map<string, number>; gameMode: string;
  onAdd: (team1: [string, string], team2: [string, string]) => Promise<void>; onClose: () => void;
}) {
  const { toast } = useToast();
  const [adding, setAdding] = useState<string | null>(null);

  const freePlayers = useMemo(() => hadir.filter((m) => !takenIds.has(m.id)), [hadir, takenIds]);
  const takenPlayers = useMemo(() => hadir.filter((m) => takenIds.has(m.id)), [hadir, takenIds]);

  const result = useMemo(() => {
    const records: PairingRecord[] = freePlayers.map((m, idx) => ({ id: m.id, className: m.class || "X", matchCount: matchCounts.get(m.id) || 0, arrival: idx }));
    return buildPairingSuggestions(records);
  }, [freePlayers, matchCounts]);

  const nameOf = (id: string) => hadir.find((m) => m.id === id)?.name || "—";
  const clsOf = (id: string) => hadir.find((m) => m.id === id)?.class || "X";

  async function handleAdd(s: PairingSuggestion) {
    setAdding(s.team1[0] + s.team1[1] + s.team2[0] + s.team2[1]);
    try { await onAdd(s.team1, s.team2); toast("success", "Draft ditambahkan"); }
    catch { toast("error", "Gagal menambah draft"); }
    finally { setAdding(null); }
  }

  const modeLabel = gameMode.startsWith("2-15") ? "2G 15" : gameMode.startsWith("2") ? "2G 21" : gameMode === "1-42" ? "1G 42" : "1G 30";

  function PlayerLine({ id }: { id: string }) {
    return (
      <span className="flex items-center gap-1.5">
        <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold ${classBadgeStyle[clsOf(id)] || "bg-gray-100 text-gray-600"}`}>{clsOf(id)}</span>
        <span className="truncate text-sm font-medium text-gray-900">{nameOf(id)}</span>
        <span className="shrink-0 text-[10px] text-gray-400">({matchCounts.get(id) || 0}x)</span>
      </span>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4 backdrop-blur-sm">
      <div className="flex max-h-[85vh] w-full max-w-xl flex-col rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <h2 className="flex items-center gap-2 text-lg font-bold text-gray-900"><Shuffle className="h-5 w-5 text-[var(--color-primary)]" /> Referensi Pairing</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100"><XIcon className="h-5 w-5" /></button>
        </div>
        <div className="border-b border-gray-100 px-6 py-3 text-xs text-gray-500">
          Prioritas: yang belum main dulu, lalu yang datang duluan. Pasangan rekan utamakan beda kelas yang cocok, lawan diseimbangkan. {freePlayers.length} pemain bebas · {takenPlayers.length} sudah terjadwal · {result.suggestions.length} usulan pertandingan.
        </div>
        <div className="flex-1 space-y-2 overflow-y-auto p-4">
          {result.suggestions.length === 0 && (
            <p className="py-8 text-center text-sm text-gray-400">Belum ada usulan. Pastikan minimal 4 pemain hadir.</p>
          )}
          {result.suggestions.map((s) => (
            <div key={s.team1[0] + s.team1[1] + s.team2[0] + s.team2[1]} className="rounded-xl border border-gray-200 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-bold text-gray-500">Tim 1</span>
                      <span className="text-[10px] text-gray-400">res {s.team1Strength} poin</span>
                    </div>
                    <span className="text-[10px] text-gray-400">vs</span>
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="text-[10px] text-gray-400">res {s.team2Strength} poin</span>
                      <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-bold text-gray-500">Tim 2</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                    <div className="space-y-1">
                      <PlayerLine id={s.team1[0]} />
                      <PlayerLine id={s.team1[1]} />
                    </div>
                    <span className="text-xs font-bold text-gray-400">vs</span>
                    <div className="space-y-1 text-right">
                      <PlayerLine id={s.team2[0]} />
                      <PlayerLine id={s.team2[1]} />
                    </div>
                  </div>
                </div>
                <button onClick={() => handleAdd(s)} disabled={adding !== null}
                  className="shrink-0 rounded-lg bg-[var(--color-primary)] px-3 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[var(--color-primary-hover)] disabled:opacity-50">{adding ? "..." : "Tambah"}</button>
              </div>
              <div className="mt-2 flex items-center gap-1.5 text-[10px]">
                <span className={`rounded-full px-2 py-0.5 font-semibold ${s.diff <= 1 ? "bg-green-50 text-green-600" : "bg-amber-50 text-amber-600"}`}>
                  {s.diff <= 1 ? "Seimbang" : `Selisih ${s.diff}`}
                </span>
                <span className="rounded-full bg-gray-100 px-2 py-0.5 font-medium text-gray-500">{modeLabel}</span>
              </div>
            </div>
          ))}

          {takenPlayers.length > 0 && (
            <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50/50 p-3">
              <p className="mb-1 text-[10px] font-bold tracking-wider text-gray-400 uppercase">Sudah terjadwal ({takenPlayers.length})</p>
              <div className="flex flex-wrap items-center gap-1.5">
                {takenPlayers.map((m) => (
                  <span key={m.id} className="flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[10px] text-gray-500 ring-1 ring-gray-200">
                    <span className={`rounded-full px-1 py-0.5 text-[8px] font-bold ${classBadgeStyle[m.class] || "bg-gray-100 text-gray-600"}`}>{m.class}</span>
                    {m.name}
                  </span>
                ))}
              </div>
            </div>
          )}

          {result.leftovers.length > 0 && (
            <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50/50 p-3">
              <p className="mb-1 text-[10px] font-bold tracking-wider text-gray-400 uppercase">Tidak ikut ({result.leftovers.length})</p>
              <div className="flex flex-wrap items-center gap-1.5">
                {result.leftovers.map((l) => (
                  <span key={l.id} className="rounded-full bg-white px-2 py-0.5 text-[10px] text-gray-500 ring-1 ring-gray-200">{nameOf(l.id)} · {l.reason}</span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function GroupSplitModal({ members, invitedIds, initialGroups, onSave, onClose }: {
  members: ApiMember[]; invitedIds: string[]; initialGroups: Group[]; onSave: (groups: Group[]) => void; onClose: () => void;
}) {
  const invitedMembers = useMemo(() => members.filter((m) => invitedIds.includes(m.id)), [members, invitedIds]);
  const nextName = (idx: number) => `Kelompok ${String.fromCharCode(65 + idx)}`;
  const [localGroups, setLocalGroups] = useState<Group[]>(() => {
    if (initialGroups.length > 0) return initialGroups.map((g) => ({ ...g, memberIds: [...g.memberIds] }));
    return [
      { id: "g-1", name: "Kelompok A", memberIds: [] },
      { id: "g-2", name: "Kelompok B", memberIds: [] },
    ];
  });
  const [groupSearch, setGroupSearch] = useState<Record<string, string>>({});
  const [focusedGroup, setFocusedGroup] = useState<string | null>(null);
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const assigned = useMemo(() => new Set(localGroups.flatMap((g) => g.memberIds)), [localGroups]);
  const unassigned = useMemo(() => invitedMembers.filter((m) => !assigned.has(m.id)), [invitedMembers, assigned]);

  function addGroup() {
    const idx = localGroups.length;
    setLocalGroups((prev) => [...prev, { id: `g-${Date.now()}-${idx}`, name: nextName(idx), memberIds: [] }]);
  }
  function removeGroup(id: string) {
    setLocalGroups((prev) => prev.filter((g) => g.id !== id));
  }
  function updateGroupName(id: string, name: string) {
    setLocalGroups((prev) => prev.map((g) => g.id === id ? { ...g, name } : g));
  }
  function addToGroup(groupId: string, memberId: string) {
    setLocalGroups((prev) => prev.map((g) => {
      if (g.id === groupId) return { ...g, memberIds: g.memberIds.includes(memberId) ? g.memberIds : [...g.memberIds, memberId] };
      return { ...g, memberIds: g.memberIds.filter((x) => x !== memberId) };
    }));
    setGroupSearch((prev) => ({ ...prev, [groupId]: "" }));
  }
  function removeFromGroup(groupId: string, memberId: string) {
    setLocalGroups((prev) => prev.map((g) => g.id === groupId ? { ...g, memberIds: g.memberIds.filter((x) => x !== memberId) } : g));
  }
  function handleRandom() {
    const shuffled = [...invitedIds].sort(() => Math.random() - 0.5);
    const n = localGroups.length > 0 ? localGroups.length : 2;
    let groups: Group[] = localGroups.length > 0 ? localGroups.map((g) => ({ ...g, memberIds: [] as string[] })) : Array.from({ length: 2 }, (_, i) => ({ id: `g-${Date.now()}-${i}`, name: nextName(i), memberIds: [] as string[] }));
    shuffled.forEach((mid, idx) => { groups[idx % n].memberIds.push(mid); });
    setLocalGroups(groups);
    setGroupSearch({});
  }
  function handleClear() {
    setLocalGroups((prev) => prev.map((g) => ({ ...g, memberIds: [] })));
    setGroupSearch({});
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-3 sm:p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] sm:max-h-[85vh] w-full max-w-3xl flex-col rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-gray-900">Bagi Kelompok</h2>
            <p className="text-[11px] sm:text-xs text-gray-400 truncate">{invitedMembers.length} peserta terdaftar · {unassigned.length} belum dibagi</p>
          </div>
          <button onClick={onClose} className="shrink-0 rounded-lg p-1.5 text-gray-400 hover:bg-gray-100"><XIcon className="h-5 w-5" /></button>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-b border-gray-100 px-4 py-2.5 sm:px-6 sm:py-3">
          <button onClick={handleRandom} className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--color-primary)] px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs font-semibold text-white shadow-sm hover:bg-[var(--color-primary-hover)]"><Shuffle className="h-3.5 w-3.5" /> Bagi Acak</button>
          <button onClick={handleClear} className="rounded-xl border border-gray-200 px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs font-medium text-gray-600 hover:bg-gray-50">Kosongkan</button>
          <button onClick={addGroup} className="rounded-xl border border-dashed border-gray-300 px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs font-medium text-gray-600 hover:border-[var(--color-primary)] hover:text-[var(--color-primary)]"><Plus className="h-3.5 w-3.5" /> Tambah Kelompok</button>
          <span className="hidden sm:inline ml-auto text-xs text-gray-400 self-center">Kelompok dari peserta terdaftar, draft hanya tampilkan yang hadir</span>
        </div>
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3 sm:space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            {localGroups.map((g) => {
              const q = (groupSearch[g.id] || "").toLowerCase();
              const filtered = unassigned.filter((m) => m.name.toLowerCase().includes(q) || (m.class || "").toLowerCase().includes(q)).slice(0, 8);
              const showDropdown = focusedGroup === g.id && q.length > 0;
              return (
                <div key={g.id} className="flex flex-col rounded-2xl border border-gray-200 bg-white p-3 sm:p-4 shadow-sm">
                  <div className="flex items-center gap-2 mb-2">
                    <input value={g.name} onChange={(e) => updateGroupName(g.id, e.target.value)} className="min-w-0 flex-1 rounded-lg border border-gray-200 px-2.5 py-1.5 text-sm font-semibold text-gray-900 focus:border-[var(--color-primary)] focus:ring-1 focus:ring-[var(--color-primary)]/20" />
                    <span className="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-500">{g.memberIds.length}</span>
                    <button onClick={() => removeGroup(g.id)} disabled={localGroups.length <= 1} className="shrink-0 rounded-lg p-1 text-gray-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-40"><XIcon className="h-4 w-4" /></button>
                  </div>
                  <div className="relative mb-2">
                    <input value={groupSearch[g.id] || ""} onChange={(e) => setGroupSearch((prev) => ({ ...prev, [g.id]: e.target.value }))} onFocus={() => { if (blurTimerRef.current) clearTimeout(blurTimerRef.current); setFocusedGroup(g.id); }} onBlur={() => { blurTimerRef.current = setTimeout(() => setFocusedGroup((curr) => curr === g.id ? null : curr), 150); }} placeholder={`Cari nama untuk + ${g.name.replace("Kelompok ","")}`} className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm shadow-sm placeholder:text-gray-400 focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/10" />
                    {showDropdown && (
                      <div className="absolute left-0 right-0 top-full z-10 mt-1 max-h-40 overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-lg">
                        {filtered.map((m) => (
                          <button key={m.id} type="button" onMouseDown={(e) => { e.preventDefault(); addToGroup(g.id, m.id); }} className="flex w-full items-center gap-2 px-3 py-2 text-sm text-left hover:bg-[var(--color-primary-light)]">
                            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gray-100 text-[10px] font-bold text-gray-600">{m.name[0]}</span>
                            <span className="flex-1 truncate font-medium text-gray-900">{m.name}</span>
                            <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${classBadgeStyle[m.class] || "bg-gray-100 text-gray-600"}`}>{m.class}</span>
                          </button>
                        ))}
                        {filtered.length === 0 && <p className="px-3 py-2 text-center text-xs text-gray-400">Tidak ditemukan / sudah di kelompok lain</p>}
                      </div>
                    )}
                  </div>
                  {g.memberIds.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-gray-200 bg-gray-50/50 px-3 py-3 text-center text-xs text-gray-400">Belum ada anggota — ketik di atas untuk cari</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5 content-start">
                      {g.memberIds.map((mid) => {
                        const m = members.find((x) => x.id === mid);
                        return <span key={mid} className="inline-flex items-center gap-1 rounded-full bg-[var(--color-primary-light)] px-2.5 py-1 text-xs font-medium text-[var(--color-primary)]">{m?.name || mid} <button onClick={() => removeFromGroup(g.id, mid)} className="rounded-full p-0.5 hover:bg-white/60"><XIcon className="h-3 w-3" /></button></span>;
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {unassigned.length > 0 && (
            <div className="rounded-xl border border-gray-200 bg-gray-50/50 px-3 py-2 flex items-center justify-between">
              <span className="text-xs font-medium text-gray-600">Sisa belum dibagi: <span className="font-bold text-gray-900">{unassigned.length}</span> orang</span>
              <span className="text-[11px] text-gray-400">Ketik di kotak kelompok untuk cari & tambah</span>
            </div>
          )}
        </div>
        <div className="flex items-center justify-between border-t border-gray-100 px-4 py-3 sm:px-6 sm:py-4">
          <p className="text-xs text-gray-400">{localGroups.reduce((s,g)=>s+g.memberIds.length,0)}/{invitedMembers.length} terbagi</p>
          <div className="flex gap-2 sm:gap-3">
            <button onClick={onClose} className="rounded-xl border border-gray-200 px-4 py-2 sm:px-5 sm:py-2 text-sm font-medium text-gray-600 hover:bg-gray-50">Batal</button>
            <button onClick={() => { const cleaned = localGroups.map((g) => ({ ...g, memberIds: g.memberIds.filter((id) => invitedIds.includes(id)) })); onSave(cleaned); }} className="rounded-xl bg-[var(--color-primary)] px-4 py-2 sm:px-5 sm:py-2 text-sm font-semibold text-white shadow-sm hover:bg-[var(--color-primary-hover)]">Simpan</button>
          </div>
        </div>
      </div>
    </div>
  );
}


