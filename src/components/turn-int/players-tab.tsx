"use client";

import { useMemo, useRef, useState } from "react";
import { apiFetch } from "@/lib/api-store";
import { useToast } from "@/components/toast";
import { LoadingOverlay } from "@/components/turn-int/loading-overlay";
import { teamProgress } from "@/lib/internal-stats";
import type { ApiInternalPlayer } from "@/lib/api-types";
import { Plus, Pencil, Trash2, Upload, Download, Search, Mars, Venus, Sparkles, RotateCcw } from "lucide-react";
import type { TurnIntTabProps } from "./types";

function parseClassQuotas(json: string | undefined | null): Record<string, number> {
  try {
    const o = JSON.parse(json || "");
    if (o && typeof o === "object" && !Array.isArray(o)) {
      const out: Record<string, number> = {};
      for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
        const key = String(k).trim().toUpperCase();
        if (/^[A-Z]$/.test(key)) out[key] = Math.max(0, Math.trunc(Number(v)) || 0);
      }
      if (Object.keys(out).length) return out;
    }
  } catch {}
  return { D: 2, E: 2, F: 3, G: 3 };
}

export function PlayersTab({ detail, reload, patchDetail }: TurnIntTabProps) {
  const { toast } = useToast();
  const { tournament, teams, players } = detail;
  const classQuotas = parseClassQuotas(tournament.classQuotas);
  const classes = Object.keys(classQuotas).sort();
  const quotaMale = tournament.quotaMale ?? 5;
  const quotaFemale = tournament.quotaFemale ?? 5;
  const fileRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState("");
  const [filterTeam, setFilterTeam] = useState("all");
  const [form, setForm] = useState({ name: "", teamId: "", class: classes[0] || "D", gender: "L", note: "" });
  const [editId, setEditId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [busyText, setBusyText] = useState<string | null>(null);

  const filtered = useMemo(() => players
    .filter((p) => filterTeam === "all" || (filterTeam === "unassigned" ? !p.teamId : p.teamId === filterTeam))
    .filter((p) => !search.trim() || p.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => (a.teamId || "").localeCompare(b.teamId || "") || a.class.localeCompare(b.class) || a.name.localeCompare(b.name)),
  [players, filterTeam, search]);

  function startEdit(player: ApiInternalPlayer) {
    setEditId(player.id);
    setForm({ name: player.name, teamId: player.teamId || "", class: player.class, gender: player.gender, note: player.note || "" });
  }

  function resetForm() {
    setEditId(null);
    setForm({ name: "", teamId: "", class: classes[0] || "D", gender: "L", note: "" });
  }

  async function savePlayer() {
    if (saving || busyText) return;
    if (!form.name.trim()) {
      toast("error", "Nama wajib diisi");
      return;
    }
    setSaving(true);
    try {
      let saved: ApiInternalPlayer;
      if (editId) {
        saved = await apiFetch<ApiInternalPlayer>(`/api/internal/${tournament.id}/players/${editId}`, { method: "PUT", body: JSON.stringify(form) });
        toast("success", "Pemain diperbarui");
      } else {
        saved = await apiFetch<ApiInternalPlayer>(`/api/internal/${tournament.id}/players`, { method: "POST", body: JSON.stringify(form) });
        toast("success", "Pemain ditambahkan");
      }
      resetForm();
      if (patchDetail) {
        const savedPlayer = saved;
        const wasEdit = !!editId;
        patchDetail((d) => ({
          ...d,
          players: wasEdit ? d.players.map((p) => (p.id === savedPlayer.id ? savedPlayer : p)) : [...d.players, savedPlayer],
        }));
      } else {
        await reload();
      }
    } catch (e) {
      toast("error", "Gagal menyimpan pemain: " + (e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function deletePlayer(player: ApiInternalPlayer) {
    if (busyText) return;
    if (!window.confirm(`Hapus pemain ${player.name}?`)) return;
    setBusyText("Menghapus pemain...");
    try {
      await apiFetch(`/api/internal/${tournament.id}/players/${player.id}`, { method: "DELETE" });
      toast("success", "Pemain dihapus");
      if (patchDetail) patchDetail((d) => ({ ...d, players: d.players.filter((p) => p.id !== player.id) }));
      else await reload();
    } catch (e) {
      toast("error", "Gagal menghapus pemain: " + (e as Error).message);
    } finally {
      setBusyText(null);
    }
  }

  async function deleteAllPlayers() {
    if (busyText || !players.length) return;
    if (!window.confirm(`Hapus semua ${players.length} pemain agar bisa import data lagi?\n\nPemain yang dipakai di pertandingan SELESAI tetap dipertahankan. Pertandingan yang melibatkan pemain yang dihapus akan dikembalikan ke BELUM LENGKAP.`)) return;
    setBusyText("Menghapus semua pemain...");
    try {
      const res = await apiFetch<{ deleted: number; kept: number; matchesUpdated: number }>(
        `/api/internal/${tournament.id}/players/delete-all`,
        { method: "POST", body: JSON.stringify({ confirm: true }) }
      );
      toast("success", `${res.deleted} pemain dihapus${res.kept ? `, ${res.kept} dipertahankan karena pertandingan selesai` : ""}`);
      await reload();
    } catch (e) {
      toast("error", "Gagal menghapus pemain: " + (e as Error).message);
    } finally {
      setBusyText(null);
    }
  }

  async function downloadTemplate() {
    try {
      const XLSX = await import("xlsx");
      const ws = XLSX.utils.aoa_to_sheet([
        ["Nama", "Kelas", "Jenis Kelamin", "Catatan"],
        ["Budi Santoso", "D", "L", ""],
        ["Siti Aminah", "E", "P", ""],
      ]);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Master Pemain");
      XLSX.writeFile(wb, "template-master-pemain-turn-int.xlsx");
    } catch (e) {
      toast("error", "Gagal membuat template: " + (e as Error).message);
    }
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: "" });
      const clean = rows.map((row) => {
        const r: Record<string, unknown> = {};
        Object.keys(row).forEach((k) => { r[k.trim().toLowerCase().replace(/\s+/g, "")] = row[k]; });
        // Tim sengaja tidak diambil dari Excel — dibagi sistem lewat "Atur Tim Otomatis".
        return {
          name: String(r["nama"] ?? r["name"] ?? "").trim(),
          class: String(r["kelas"] ?? r["class"] ?? "").trim(),
          gender: String(r["jeniskelamin"] ?? r["gender"] ?? r["jk"] ?? "").trim(),
          note: String(r["catatan"] ?? r["note"] ?? "").trim(),
        };
      }).filter((row) => row.name);
      if (!clean.length) {
        toast("error", "Tidak ada baris valid. Gunakan header: Nama, Kelas, Jenis Kelamin");
        return;
      }
      const res = await apiFetch<{ imported: number; skipped: number; errors: string[] }>(
        `/api/internal/${tournament.id}/players/import`,
        { method: "POST", body: JSON.stringify({ players: clean }) }
      );
      if (res.errors?.length) toast("error", `${res.imported} diimpor. ${res.errors.slice(0, 3).join(" | ")}`);
      else toast("success", `${res.imported} pemain diimpor. Gunakan “Atur Tim Otomatis” untuk membagi tim`);
      await reload();
    } catch (err) {
      toast("error", "Gagal import: " + (err as Error).message);
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function autoAssign() {
    const unassigned = players.filter((p) => !p.teamId).length;
    if (!unassigned) {
      toast("error", "Tidak ada pemain yang belum diatur timnya. Gunakan “Atur Ulang Tim”.");
      return;
    }
    if (!window.confirm(`Bagikan ${unassigned} pemain yang belum punya tim ke ${teams.length} tim secara otomatis berdasarkan kuota class & gender di Setup?\n\nPemain yang sudah punya tim tidak diubah.`)) return;
    setAssigning(true);
    try {
      const res = await apiFetch<{ assigned: number }>(`/api/internal/${tournament.id}/players/auto-assign`, {
        method: "POST", body: JSON.stringify({}),
      });
      toast("success", `${res.assigned} pemain berhasil diatur ke tim`);
      await reload();
    } catch (err) {
      toast("error", "Gagal mengatur tim otomatis: " + (err as Error).message);
    } finally {
      setAssigning(false);
    }
  }

  async function reassignAll() {
    if (!players.length || !teams.length) return;
    if (!window.confirm(`Bagikan ulang semua ${players.length} pemain ke ${teams.length} tim berdasarkan kuota class & gender terbaru?\n\nPenempatan tim yang sudah ada akan diganti. Pemain yang dipakai di pertandingan SELESAI tidak diubah. Pemain yang pindah tim akan dikosongkan dari pertandingan yang belum selesai.`)) return;
    setAssigning(true);
    try {
      const res = await apiFetch<{ assigned: number; kept?: number; matchesCleared?: number }>(`/api/internal/${tournament.id}/players/auto-assign`, {
        method: "POST", body: JSON.stringify({ reset: true }),
      });
      toast(
        "success",
        `${res.assigned} pemain dibagikan ulang` +
          (res.kept ? `, ${res.kept} pemain pertandingan selesai tetap dipertahankan` : "") +
          (res.matchesCleared ? `, ${res.matchesCleared} pertandingan dikosongkan pemainnya` : "")
      );
      await reload();
    } catch (err) {
      toast("error", "Gagal mengatur ulang tim: " + (err as Error).message);
    } finally {
      setAssigning(false);
    }
  }

  return (
    <div className="space-y-5">
      <LoadingOverlay
        show={saving || importing || assigning || busyText !== null}
        text={busyText ?? (saving ? "Menyimpan pemain..." : importing ? "Mengimpor pemain..." : "Mengatur tim otomatis...")}
      />
      <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Master Pemain Turn Int</h2>
          <div className="flex gap-2">
            <button onClick={downloadTemplate} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-2 text-sm hover:bg-gray-50">
              <Download className="h-4 w-4" /> Template
            </button>
            <button onClick={() => fileRef.current?.click()} disabled={importing} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-2 text-sm hover:bg-gray-50 disabled:opacity-50">
              <Upload className="h-4 w-4" /> {importing ? "Mengimpor..." : "Import .xlsx"}
            </button>
            <button onClick={autoAssign} disabled={assigning} className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-3 py-2 text-sm font-semibold text-white hover:bg-[var(--color-primary-hover)] disabled:opacity-50">
              <Sparkles className="h-4 w-4" /> {assigning ? "Mengatur..." : "Atur Tim Otomatis"}
            </button>
            <button onClick={reassignAll} disabled={assigning} className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-primary)] px-3 py-2 text-sm font-semibold text-[var(--color-primary)] hover:bg-[var(--color-primary-light)] disabled:opacity-50" title="Kosongkan semua tim lalu bagikan ulang sesuai kuota terbaru">
              <RotateCcw className="h-4 w-4" /> {assigning ? "Mengatur..." : "Atur Ulang Tim"}
            </button>
            <button onClick={deleteAllPlayers} disabled={Boolean(busyText) || !players.length} className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50" title="Hapus semua pemain untuk mengimpor ulang data">
              <Trash2 className="h-4 w-4" /> Hapus Semua Pemain
            </button>
            <input ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={handleImport} />
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-[2fr_1.2fr_0.7fr_0.8fr_1.2fr_auto] sm:items-end">
          <label className="text-sm"><span className="mb-1 block font-medium">Nama</span>
            <input className="w-full rounded-lg border border-gray-300 px-3 py-2" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </label>
          <label className="text-sm"><span className="mb-1 block font-medium">Tim</span>
            <select className="w-full rounded-lg border border-gray-300 px-3 py-2" value={form.teamId} onChange={(e) => setForm({ ...form, teamId: e.target.value })}>
              <option value="">Belum diatur</option>
              {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <label className="text-sm"><span className="mb-1 block font-medium">Class</span>
            <select className="w-full rounded-lg border border-gray-300 px-3 py-2" value={form.class} onChange={(e) => setForm({ ...form, class: e.target.value })}>
              {classes.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className="text-sm"><span className="mb-1 block font-medium">Gender</span>
            <select className="w-full rounded-lg border border-gray-300 px-3 py-2" value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
              <option value="L">Cowok</option>
              <option value="P">Cewek</option>
            </select>
          </label>
          <label className="text-sm"><span className="mb-1 block font-medium">Catatan</span>
            <input className="w-full rounded-lg border border-gray-300 px-3 py-2" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </label>
          <div className="flex gap-2">
            <button onClick={savePlayer} disabled={saving} className="inline-flex items-center gap-1 rounded-lg bg-[var(--color-primary)] px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
              {editId ? <Pencil className="h-4 w-4" /> : <Plus className="h-4 w-4" />}{editId ? "Update" : "Tambah"}
            </button>
            {editId && <button onClick={resetForm} className="rounded-lg border border-gray-300 px-3 py-2 text-sm">Batal</button>}
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-52">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
            <input
              className="w-full rounded-lg border border-gray-300 pl-9 pr-3 py-2 text-sm"
              placeholder="Cari pemain"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select className="rounded-lg border border-gray-300 px-3 py-2 text-sm" value={filterTeam} onChange={(e) => setFilterTeam(e.target.value)}>
            <option value="all">Semua tim</option>
            <option value="unassigned">Belum diatur</option>
            {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>

        <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {teams.map((team) => {
            const progress = teamProgress(players, team.id);
            return (
              <div key={team.id} className="rounded-xl border border-gray-100 bg-gray-50 p-3 text-xs">
                <div className="mb-2 flex items-center justify-between font-semibold text-gray-700">
                  <span>{team.name}</span><span>{progress.total} pemain</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {classes.map((c) => (
                    <span key={c} className={`rounded px-1.5 py-0.5 ${(progress.byClass[c] || 0) >= (classQuotas[c] || 0) ? "bg-green-100 text-green-700" : "bg-white text-gray-500"}`}>
                      {c} {progress.byClass[c] || 0}/{classQuotas[c] || 0}
                    </span>
                  ))}
                  <span className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 ${progress.byGender.L >= quotaMale ? "bg-green-100 text-green-700" : "bg-white text-gray-500"}`}>
                    <Mars className="h-3 w-3" />{progress.byGender.L}/{quotaMale}
                  </span>
                  <span className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 ${progress.byGender.P >= quotaFemale ? "bg-green-100 text-green-700" : "bg-white text-gray-500"}`}>
                    <Venus className="h-3 w-3" />{progress.byGender.P}/{quotaFemale}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-gray-200 text-left text-xs uppercase text-gray-500">
              <tr><th className="py-2">Nama</th><th>Tim</th><th>Class</th><th>Gender</th><th>Catatan</th><th></th></tr>
            </thead>
            <tbody>
              {filtered.map((p) => (
                <tr key={p.id} className="border-b border-gray-100 last:border-0">
                  <td className="py-2 font-medium">{p.name}</td>
                  <td>{p.teamId ? teams.find((t) => t.id === p.teamId)?.name || "-" : <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-700">Belum diatur</span>}</td>
                  <td><span className="rounded bg-[var(--color-primary)]/10 px-2 py-0.5 text-xs font-semibold text-[var(--color-primary)]">{p.class}</span></td>
                  <td>{p.gender === "L" ? <Mars className="inline h-4 w-4 text-blue-500" /> : <Venus className="inline h-4 w-4 text-pink-500" />}</td>
                  <td className="text-gray-500">{p.note || "-"}</td>
                  <td className="text-right">
                    <button onClick={() => startEdit(p)} className="rounded p-1.5 text-gray-500 hover:bg-gray-100"><Pencil className="h-4 w-4" /></button>
                    <button onClick={() => deletePlayer(p)} disabled={busyText !== null} className="rounded p-1.5 text-red-500 hover:bg-red-50 disabled:opacity-50"><Trash2 className="h-4 w-4" /></button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-gray-400">Belum ada pemain.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
