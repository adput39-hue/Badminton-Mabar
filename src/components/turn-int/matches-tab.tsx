"use client";

import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api-store";
import { useToast } from "@/components/toast";
import { LoadingOverlay } from "@/components/turn-int/loading-overlay";
import type { ApiInternalMatch, ApiInternalPlayer, ApiInternalTeam } from "@/lib/api-types";
import type { TurnIntTabProps } from "./types";
import { Plus, Save, Trash2, Grid3X3, AlertCircle, CheckCircle, Sparkles } from "lucide-react";

const DEFAULT_CATEGORIES = ["D-E", "D-F", "E-F", "G-G", "F-G"];

function parsePairCategories(v: string | undefined | null): string[] {
  const out: string[] = [];
  for (const part of String(v ?? "").split(",")) {
    const c = part.trim().toUpperCase().replace(/\s+/g, "");
    if (/^[A-Z]-[A-Z]$/.test(c) && !out.includes(c)) out.push(c);
  }
  return out.length ? out : [...DEFAULT_CATEGORIES];
}

function categoryClasses(category: string): [string, string] | null {
  const parts = category.split("-");
  return parts.length === 2 ? [parts[0], parts[1]] : null;
}

function statusClass(status: string) {
  if (status === "SELESAI") return "bg-green-100 text-green-700";
  if (status === "BELUM LENGKAP") return "bg-gray-100 text-gray-600";
  return "bg-amber-100 text-amber-700";
}

function MatchRow({
  match, tournamentId, teams, players, targetScore, reload, playedCounts, sameRoundPlayerIds, number, categories, patchDetail,
}: {
  match: ApiInternalMatch;
  tournamentId: string;
  teams: ApiInternalTeam[];
  players: ApiInternalPlayer[];
  targetScore: number;
  reload: () => Promise<void>;
  playedCounts: Record<string, number>;
  sameRoundPlayerIds: ReadonlySet<string>;
  number: number;
  categories: string[];
  patchDetail?: TurnIntTabProps["patchDetail"];
}) {
  const { toast } = useToast();
  const [form, setForm] = useState({
    round: match.round,
    court: match.court,
    team1Id: match.team1Id || "",
    team2Id: match.team2Id || "",
    p1aId: match.p1aId || "",
    p1bId: match.p1bId || "",
    p2aId: match.p2aId || "",
    p2bId: match.p2bId || "",
    category1: match.category1 || "",
    category2: match.category2 || "",
    score1: match.score1 ?? "",
    score2: match.score2 ?? "",
    note: match.note || "",
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm({
      round: match.round,
      court: match.court,
      team1Id: match.team1Id || "",
      team2Id: match.team2Id || "",
      p1aId: match.p1aId || "",
      p1bId: match.p1bId || "",
      p2aId: match.p2aId || "",
      p2bId: match.p2bId || "",
      category1: match.category1 || "",
      category2: match.category2 || "",
      score1: match.score1 ?? "",
      score2: match.score2 ?? "",
      note: match.note || "",
    });
  }, [match]);

  // Dengan kategori: dropdown mengikuti class. Tanpa kategori: mengikuti gender (cowok/cewek).
  const cat1 = categoryClasses(form.category1);
  const cat2 = categoryClasses(form.category2);
  const byPlayed = (list: ApiInternalPlayer[]) =>
    [...list].sort((a, b) => (playedCounts[a.id] || 0) - (playedCounts[b.id] || 0) || a.name.localeCompare(b.name));
  const side1A = byPlayed(players.filter((p) => p.teamId === form.team1Id && (cat1 ? p.class === cat1[0] : p.gender === "L")));
  const side1B = byPlayed(players.filter((p) => p.teamId === form.team1Id && (cat1 ? p.class === cat1[1] : p.gender === "P")));
  const side2A = byPlayed(players.filter((p) => p.teamId === form.team2Id && (cat2 ? p.class === cat2[0] : p.gender === "L")));
  const side2B = byPlayed(players.filter((p) => p.teamId === form.team2Id && (cat2 ? p.class === cat2[1] : p.gender === "P")));
  const roundConflicts = [form.p1aId, form.p1bId, form.p2aId, form.p2bId].filter(
    (id): id is string => !!id && sameRoundPlayerIds.has(id)
  );

  function changeTeam(side: 1 | 2, teamId: string) {
    if (side === 1) setForm((f) => ({ ...f, team1Id: teamId, p1aId: "", p1bId: "" }));
    else setForm((f) => ({ ...f, team2Id: teamId, p2aId: "", p2bId: "" }));
  }

  function changeCategory(side: 1 | 2, category: string) {
    if (side === 1) setForm((f) => ({ ...f, category1: category, p1aId: "", p1bId: "" }));
    else setForm((f) => ({ ...f, category2: category, p2aId: "", p2bId: "" }));
  }

  async function save() {
    setSaving(true);
    try {
      const updated = await apiFetch<ApiInternalMatch>(`/api/internal/${tournamentId}/matches/${match.id}`, {
        method: "PUT",
        body: JSON.stringify(form),
      });
      toast("success", "Pertandingan disimpan");
      if (patchDetail) {
        patchDetail((d) => ({ ...d, matches: d.matches.map((m) => (m.id === updated.id ? updated : m)) }));
      } else {
        await reload();
      }
    } catch (e) {
      toast("error", "Gagal menyimpan: " + (e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!window.confirm("Hapus pertandingan ini?")) return;
    try {
      await apiFetch(`/api/internal/${tournamentId}/matches/${match.id}`, { method: "DELETE" });
      await reload();
    } catch (e) {
      toast("error", "Gagal menghapus: " + (e as Error).message);
    }
  }

  const selectClass = "w-full rounded border border-gray-300 px-2 py-1.5 text-xs";
  const teamOptions = teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>);

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-3">
      <LoadingOverlay show={saving} text="Menyimpan pertandingan..." />
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-gray-500">
          <span className="w-7 shrink-0 text-center text-sm font-bold text-gray-700">{number}</span>
          <span className="rounded bg-gray-100 px-2 py-1">R{match.round}</span>
          <span className="rounded bg-gray-100 px-2 py-1">Court {match.court}</span>
          {(match.category1 || match.category2) && (
            <span className="rounded bg-[var(--color-primary)]/10 px-2 py-1 text-[var(--color-primary)]">
              {match.category1 || "-"} vs {match.category2 || "-"}
            </span>
          )}
          <span className={`inline-flex items-center gap-1 rounded px-2 py-1 ${statusClass(match.status)}`}>
            {match.status === "SELESAI" ? <CheckCircle className="h-3 w-3" /> : <AlertCircle className="h-3 w-3" />}
            {match.status}
          </span>
        </div>
        <button onClick={remove} className="rounded p-1.5 text-red-500 hover:bg-red-50"><Trash2 className="h-4 w-4" /></button>
      </div>

      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-6 xl:items-end">
        <label className="text-xs text-gray-500">Ronde
          <input type="number" min={1} className={selectClass} value={form.round} onChange={(e) => setForm({ ...form, round: Number(e.target.value) })} />
        </label>
        <label className="text-xs text-gray-500">Court
          <input type="number" min={1} className={selectClass} value={form.court} onChange={(e) => setForm({ ...form, court: Number(e.target.value) })} />
        </label>
        <label className="text-xs text-gray-500">Tim 1
          <select className={selectClass} value={form.team1Id} onChange={(e) => changeTeam(1, e.target.value)}>
            <option value="">-</option>{teamOptions}
          </select>
        </label>
        <label className="text-xs text-gray-500">Kategori 1
          <select className={selectClass} value={form.category1} onChange={(e) => changeCategory(1, e.target.value)}>
            <option value="">Bebas</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label className="text-xs text-gray-500">Tim 2
          <select className={selectClass} value={form.team2Id} onChange={(e) => changeTeam(2, e.target.value)}>
            <option value="">-</option>{teamOptions}
          </select>
        </label>
        <label className="text-xs text-gray-500">Kategori 2
          <select className={selectClass} value={form.category2} onChange={(e) => changeCategory(2, e.target.value)}>
            <option value="">Bebas</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>

        <label className="text-xs text-gray-500">{cat1 ? `Pemain 1 (${cat1[0]})` : "Cowok 1"}
          <select className={selectClass} value={form.p1aId} onChange={(e) => setForm({ ...form, p1aId: e.target.value })}>
            <option value="">-</option>{side1A.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.class}) · main {playedCounts[p.id] || 0}x</option>)}
          </select>
        </label>
        <label className="text-xs text-gray-500">{cat1 ? `Pemain 1 (${cat1[1]})` : "Cewek 1"}
          <select className={selectClass} value={form.p1bId} onChange={(e) => setForm({ ...form, p1bId: e.target.value })}>
            <option value="">-</option>{side1B.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.class}) · main {playedCounts[p.id] || 0}x</option>)}
          </select>
        </label>
        <label className="text-xs text-gray-500">{cat2 ? `Pemain 2 (${cat2[0]})` : "Cowok 2"}
          <select className={selectClass} value={form.p2aId} onChange={(e) => setForm({ ...form, p2aId: e.target.value })}>
            <option value="">-</option>{side2A.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.class}) · main {playedCounts[p.id] || 0}x</option>)}
          </select>
        </label>
        <label className="text-xs text-gray-500">{cat2 ? `Pemain 2 (${cat2[1]})` : "Cewek 2"}
          <select className={selectClass} value={form.p2bId} onChange={(e) => setForm({ ...form, p2bId: e.target.value })}>
            <option value="">-</option>{side2B.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.class}) · main {playedCounts[p.id] || 0}x</option>)}
          </select>
        </label>

        <label className="text-xs text-gray-500">Skor 1
          <input type="number" min={0} max={targetScore} className={selectClass} value={form.score1} onChange={(e) => setForm({ ...form, score1: e.target.value })} />
        </label>
        <label className="text-xs text-gray-500">Skor 2
          <input type="number" min={0} max={targetScore} className={selectClass} value={form.score2} onChange={(e) => setForm({ ...form, score2: e.target.value })} />
        </label>
        <button
          onClick={save}
          disabled={saving}
          className="inline-flex items-center gap-1 rounded-lg bg-[var(--color-primary)] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
        >
          <Save className="h-3.5 w-3.5" /> {saving ? "..." : "Simpan"}
        </button>
      </div>
      {roundConflicts.length > 0 && (
        <p className="mt-2 flex items-center gap-1.5 rounded bg-amber-50 px-2 py-1 text-xs text-amber-700">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          Pemain yang sama juga terpilih di ronde ini di court lain.
        </p>
      )}
      <input
        className="mt-2 w-full rounded border border-gray-200 px-2 py-1 text-xs"
        placeholder="Catatan (opsional)"
        value={form.note}
        onChange={(e) => setForm({ ...form, note: e.target.value })}
      />
    </div>
  );
}

export function MatchesTab({ detail, reload, patchDetail }: TurnIntTabProps) {
  const { toast } = useToast();
  const { tournament, teams, players, matches } = detail;
  const [filterRound, setFilterRound] = useState("all");
  const [busyText, setBusyText] = useState<string | null>(null);

  const rounds = useMemo(() => [...new Set(matches.map((m) => m.round))].sort((a, b) => a - b), [matches]);
  const visible = filterRound === "all" ? matches : matches.filter((m) => m.round === Number(filterRound));
  const matchNumbers = useMemo(() => {
    const map = new Map<string, number>();
    [...matches].sort((a, b) => a.round - b.round || a.court - b.court).forEach((m, i) => map.set(m.id, i + 1));
    return map;
  }, [matches]);
  const categories = useMemo(() => parsePairCategories(tournament.pairCategories), [tournament.pairCategories]);
  const playedCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    matches.forEach((m) => [m.p1aId, m.p1bId, m.p2aId, m.p2bId].forEach((id) => {
      if (id) counts[id] = (counts[id] || 0) + 1;
    }));
    return counts;
  }, [matches]);

  async function addMatch() {
    if (busyText) return;
    setBusyText("Menambah match...");
    const last = matches.reduce((acc, m) => ({ round: Math.max(acc.round, m.round), court: Math.max(acc.court, m.court) }), { round: 0, court: 0 });
    const round = last.court >= tournament.courtCount ? last.round + 1 : last.round || 1;
    const court = last.court >= tournament.courtCount ? 1 : (last.court || 0) + 1;
    try {
      await apiFetch(`/api/internal/${tournament.id}/matches`, {
        method: "POST",
        body: JSON.stringify({ round, court }),
      });
      await reload();
    } catch (e) {
      toast("error", "Gagal menambah match: " + (e as Error).message);
    } finally {
      setBusyText(null);
    }
  }

  async function generate() {
    if (busyText) return;
    if (!window.confirm("Generate jadwal acak (tim + kategori) sekarang? Pertandingan yang sudah terisi pemain/skor akan ditimpa.")) return;
    setBusyText("Membuat jadwal acak...");
    try {
      const res = await apiFetch<{ created: number; rounds: number }>(`/api/internal/${tournament.id}/generate`, {
        method: "POST", body: JSON.stringify({ force: true }),
      });
      toast("success", `${res.created} pertandingan dibuat dalam ${res.rounds} ronde. Tinggal pilih pemainnya.`);
      await reload();
    } catch (e) {
      toast("error", "Gagal generate: " + (e as Error).message);
    } finally {
      setBusyText(null);
    }
  }

  async function autoFillPlayers() {
    if (busyText || !matches.length) return;
    const ok = window.confirm(
      "Isi pemain otomatis untuk slot yang masih kosong?\n\nPemain dipilih paling jarang main (seimbang), tidak dobel dalam satu ronde, sesuai tim & class kategorinya. Pilihan manual dan skor tidak diubah."
    );
    if (!ok) return;
    setBusyText("Mengisi pemain otomatis...");
    try {
      const res = await apiFetch<{ filledSlots: number; filledMatches: number; unfilledSlots: number }>(
        `/api/internal/${tournament.id}/matches/auto-fill-players`,
        { method: "POST", body: JSON.stringify({}) }
      );
      toast(
        "success",
        `${res.filledSlots} slot pemain terisi di ${res.filledMatches} match.` +
          (res.unfilledSlots ? ` ${res.unfilledSlots} slot belum terisi (cek pemain per class).` : "")
      );
      await reload();
    } catch (e) {
      toast("error", "Gagal mengisi pemain otomatis: " + (e as Error).message);
    } finally {
      setBusyText(null);
    }
  }

  async function deleteAllMatches() {
    if (busyText || !matches.length) return;
    const ok = window.confirm(
      `Hapus semua ${matches.length} pertandingan di turnamen ini?\n\nTindakan ini tidak bisa dibatalkan. Pemain dan tim tidak ikut terhapus.`
    );
    if (!ok) return;
    setBusyText("Menghapus semua pertandingan...");
    try {
      const res = await apiFetch<{ deleted: number }>(`/api/internal/${tournament.id}/matches/delete-all`, {
        method: "POST", body: JSON.stringify({ confirm: true }),
      });
      toast("success", `${res.deleted} pertandingan dihapus`);
      await reload();
    } catch (e) {
      toast("error", "Gagal menghapus semua: " + (e as Error).message);
    } finally {
      setBusyText(null);
    }
  }

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <LoadingOverlay show={busyText !== null} text={busyText ?? ""} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">Input Pertandingan</h2>
          <p className="text-xs text-gray-500">Target skor {tournament.targetScore} tanpa deuce. Pemenang harus tepat {tournament.targetScore}.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select className="rounded-lg border border-gray-300 px-3 py-2 text-sm" value={filterRound} onChange={(e) => setFilterRound(e.target.value)}>
            <option value="all">Semua ronde</option>
            {rounds.map((r) => <option key={r} value={r}>Ronde {r}</option>)}
          </select>
          <button onClick={generate} disabled={busyText !== null} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-2 text-sm hover:bg-gray-50 disabled:opacity-50">
            <Grid3X3 className="h-4 w-4" /> Generate jadwal acak
          </button>
          <button
            onClick={autoFillPlayers}
            disabled={matches.length === 0 || busyText !== null}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-3 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Sparkles className="h-4 w-4" /> Isi Pemain Otomatis
          </button>
          <button onClick={addMatch} disabled={busyText !== null} className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
            <Plus className="h-4 w-4" /> Tambah match
          </button>
          <button
            onClick={deleteAllMatches}
            disabled={matches.length === 0 || busyText !== null}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 className="h-4 w-4" /> Hapus semua
          </button>
        </div>
      </div>

      <div className="space-y-3">
        {visible.map((match) => {
          const sameRoundPlayerIds = new Set<string>();
          matches
            .filter((x) => x.round === match.round && x.id !== match.id)
            .forEach((x) => [x.p1aId, x.p1bId, x.p2aId, x.p2bId].forEach((id) => { if (id) sameRoundPlayerIds.add(id); }));
          return (
            <MatchRow
              key={match.id}
              match={match}
              tournamentId={tournament.id}
              teams={teams}
              players={players}
              targetScore={tournament.targetScore}
              reload={reload}
              playedCounts={playedCounts}
              sameRoundPlayerIds={sameRoundPlayerIds}
              number={matchNumbers.get(match.id) || 0}
              categories={categories}
              patchDetail={patchDetail}
            />
          );
        })}
        {visible.length === 0 && (
          <div className="py-10 text-center text-sm text-gray-400">
            Belum ada pertandingan. Klik “Generate jadwal acak” — tim & kategori class langsung terisi acak, kamu tinggal pilih nama pemainnya.
          </div>
        )}
      </div>
    </section>
  );
}
