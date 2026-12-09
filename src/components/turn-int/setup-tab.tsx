"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-store";
import { useToast } from "@/components/toast";
import { Plus, Pencil, Trash2, Save, RefreshCw, Grid3X3, Check, RotateCcw } from "lucide-react";
import type { TurnIntTabProps } from "./types";
import { todayDateOnly } from "@/lib/utils";
import { LoadingOverlay } from "@/components/turn-int/loading-overlay";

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

export function SetupTab({ detail, reload, patchDetail, onDeleted }: TurnIntTabProps & { onDeleted: () => void }) {
  const { toast } = useToast();
  const { tournament, teams } = detail;
  const [settings, setSettings] = useState({
    name: tournament.name,
    eventDate: tournament.eventDate || todayDateOnly(),
    classQuotas: parseClassQuotas(tournament.classQuotas),
    pairCategories: tournament.pairCategories || "D-E,D-F,E-F,G-G,F-G",
    quotaMale: tournament.quotaMale ?? 5,
    quotaFemale: tournament.quotaFemale ?? 5,
    targetScore: tournament.targetScore,
    courtCount: tournament.courtCount,
    roundCount: tournament.roundCount,
    winPoints: tournament.winPoints,
    lossPoints: tournament.lossPoints,
    status: tournament.status,
  });
  const [classListText, setClassListText] = useState(() =>
    Object.keys(parseClassQuotas(tournament.classQuotas)).sort().join(",")
  );
  const [teamName, setTeamName] = useState("");
  const [editTeamId, setEditTeamId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyText, setBusyText] = useState<string | null>(null);

  useEffect(() => {
    setSettings({
      name: tournament.name,
      eventDate: tournament.eventDate || todayDateOnly(),
      classQuotas: parseClassQuotas(tournament.classQuotas),
      pairCategories: tournament.pairCategories || "D-E,D-F,E-F,G-G,F-G",
      quotaMale: tournament.quotaMale ?? 5,
      quotaFemale: tournament.quotaFemale ?? 5,
      targetScore: tournament.targetScore,
      courtCount: tournament.courtCount,
      roundCount: tournament.roundCount,
      winPoints: tournament.winPoints,
      lossPoints: tournament.lossPoints,
      status: tournament.status,
    });
    setClassListText(Object.keys(parseClassQuotas(tournament.classQuotas)).sort().join(","));
  }, [tournament]);

  function changeClassList(text: string) {
    setClassListText(text);
    const letters = [...new Set(
      text.toUpperCase().split(/[\s,]+/).map((s) => s.trim()).filter((s) => /^[A-Z]$/.test(s))
    )];
    setSettings((prev) => {
      const quotas: Record<string, number> = {};
      for (const l of letters) quotas[l] = prev.classQuotas[l] ?? 1;
      return { ...prev, classQuotas: quotas };
    });
  }

  async function saveSettings() {
    if (saving || busyText) return;
    setSaving(true);
    try {
      const updated = await apiFetch<typeof tournament>(`/api/internal/${tournament.id}`, {
        method: "PUT",
        body: JSON.stringify(settings),
      });
      toast("success", "Pengaturan turnamen disimpan");
      if (patchDetail) patchDetail((d) => ({ ...d, tournament: updated }));
      else await reload();
    } catch (e) {
      toast("error", "Gagal menyimpan: " + (e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function addTeam() {
    if (!teamName.trim() || busyText) return;
    setBusyText("Menambah tim...");
    try {
      await apiFetch(`/api/internal/${tournament.id}/teams`, {
        method: "POST",
        body: JSON.stringify({ name: teamName.trim() }),
      });
      setTeamName("");
      toast("success", "Tim ditambahkan");
      await reload();
    } catch (e) {
      toast("error", "Gagal menambah tim: " + (e as Error).message);
    } finally {
      setBusyText(null);
    }
  }

  async function saveTeam(id: string) {
    if (busyText) return;
    setBusyText("Menyimpan tim...");
    try {
      await apiFetch(`/api/internal/${tournament.id}/teams/${id}`, {
        method: "PUT",
        body: JSON.stringify({ name: editName }),
      });
      setEditTeamId(null);
      await reload();
    } catch (e) {
      toast("error", "Gagal mengubah tim: " + (e as Error).message);
    } finally {
      setBusyText(null);
    }
  }

  async function deleteTeam(id: string, name: string) {
    if (busyText) return;
    if (!window.confirm(`Hapus tim ${name}?`)) return;
    setBusyText("Menghapus tim...");
    try {
      await apiFetch(`/api/internal/${tournament.id}/teams/${id}`, { method: "DELETE" });
      toast("success", "Tim dihapus");
      await reload();
    } catch (e) {
      toast("error", "Gagal menghapus tim: " + (e as Error).message);
    } finally {
      setBusyText(null);
    }
  }

  async function generateSlots() {
    if (busyText) return;
    if (!window.confirm("Generate jadwal acak (tim + kategori) sekarang? Pertandingan yang sudah terisi pemain/skor akan ditimpa.")) return;
    setBusyText("Membuat jadwal acak...");
    try {
      const res = await apiFetch<{ created: number; rounds: number }>(`/api/internal/${tournament.id}/generate`, {
        method: "POST",
        body: JSON.stringify({ force: true }),
      });
      toast("success", `${res.created} pertandingan dibuat dalam ${res.rounds} ronde. Tinggal pilih pemainnya di tab Pertandingan.`);
      await reload();
    } catch (e) {
      toast("error", "Gagal membuat jadwal: " + (e as Error).message);
    } finally {
      setBusyText(null);
    }
  }

  async function recalculate() {
    if (busyText) return;
    setBusyText("Menghitung ulang status...");
    try {
      const res = await apiFetch<{ updated: number }>(`/api/internal/${tournament.id}/recalculate`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      toast("success", `${res.updated} status pertandingan diperbarui`);
      await reload();
    } catch (e) {
      toast("error", "Gagal menghitung ulang: " + (e as Error).message);
    } finally {
      setBusyText(null);
    }
  }

  async function resetEvent() {
    if (busyText) return;
    const ok = window.confirm(
      `Reset turnamen "${tournament.name}"?\n\n• Semua pertandingan dihapus permanen (klasemen & MVP ikut kosong)\n• Semua pemain dihapus\n• Tim dan pengaturan (class, kategori, target skor) tetap dipertahankan\n\nSetelah reset: import pemain → Atur Ulang Tim → Generate jadwal acak → Isi Pemain Otomatis.`
    );
    if (!ok) return;
    setBusyText("Mengreset turnamen...");
    try {
      const res = await apiFetch<{ deletedMatches: number; deletedPlayers: number }>(
        `/api/internal/${tournament.id}/reset`,
        { method: "POST", body: JSON.stringify({ confirm: true }) }
      );
      toast("success", `Reset selesai: ${res.deletedMatches} pertandingan dan ${res.deletedPlayers} pemain dihapus`);
      await reload();
    } catch (e) {
      toast("error", "Gagal mereset turnamen: " + (e as Error).message);
    } finally {
      setBusyText(null);
    }
  }

  async function deleteEvent() {
    if (busyText) return;
    if (!window.confirm(`Hapus seluruh turnamen "${tournament.name}" beserta datanya?`)) return;
    setBusyText("Menghapus turnamen...");
    try {
      await apiFetch(`/api/internal/${tournament.id}`, { method: "DELETE" });
      toast("success", "Turnamen dihapus");
      onDeleted();
    } catch (e) {
      toast("error", "Gagal menghapus turnamen: " + (e as Error).message);
    } finally {
      setBusyText(null);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <LoadingOverlay show={saving || busyText !== null} text={busyText ?? "Menyimpan pengaturan..."} />
      <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 className="mb-4 text-lg font-semibold">Pengaturan Turnamen</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="sm:col-span-2 text-sm">
            <span className="mb-1 block font-medium">Nama</span>
            <input
              className="w-full rounded-lg border border-gray-300 px-3 py-2"
              value={settings.name}
              onChange={(e) => setSettings({ ...settings, name: e.target.value })}
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Tanggal turnamen</span>
            <input
              type="date"
              className="w-full rounded-lg border border-gray-300 px-3 py-2"
              value={settings.eventDate}
              onChange={(e) => setSettings({ ...settings, eventDate: e.target.value })}
            />
          </label>
          <label className="sm:col-span-2 text-sm">
            <span className="mb-1 block font-medium">Class yang dipakai (pisah koma, contoh: C,D,E,F)</span>
            <input
              className="w-full rounded-lg border border-gray-300 px-3 py-2 uppercase"
              value={classListText}
              onChange={(e) => changeClassList(e.target.value)}
              placeholder="D,E,F,G"
            />
          </label>
          {Object.keys(settings.classQuotas).sort().map((c) => (
            <label key={c} className="text-sm">
              <span className="mb-1 block font-medium">Class {c} / tim</span>
              <input
                type="number" min={0}
                className="w-full rounded-lg border border-gray-300 px-3 py-2"
                value={settings.classQuotas[c]}
                onChange={(e) => setSettings({ ...settings, classQuotas: { ...settings.classQuotas, [c]: Math.max(0, Number(e.target.value) || 0) } })}
              />
            </label>
          ))}
          <label className="sm:col-span-2 text-sm">
            <span className="mb-1 block font-medium">Kategori pasangan (pisah koma, contoh: D-E,D-F,E-F,G-G,F-G)</span>
            <input
              className="w-full rounded-lg border border-gray-300 px-3 py-2 uppercase"
              value={settings.pairCategories}
              onChange={(e) => setSettings({ ...settings, pairCategories: e.target.value })}
              placeholder="D-E,D-F,E-F,G-G,F-G"
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Kuota cowok / tim</span>
            <input
              type="number" min={0}
              className="w-full rounded-lg border border-gray-300 px-3 py-2"
              value={settings.quotaMale}
              onChange={(e) => setSettings({ ...settings, quotaMale: Math.max(0, Number(e.target.value) || 0) })}
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Kuota cewek / tim</span>
            <input
              type="number" min={0}
              className="w-full rounded-lg border border-gray-300 px-3 py-2"
              value={settings.quotaFemale}
              onChange={(e) => setSettings({ ...settings, quotaFemale: Math.max(0, Number(e.target.value) || 0) })}
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Target skor</span>
            <select
              className="w-full rounded-lg border border-gray-300 px-3 py-2"
              value={settings.targetScore}
              onChange={(e) => setSettings({ ...settings, targetScore: Number(e.target.value) })}
            >
              <option value={30}>30 (default)</option>
              <option value={42}>42</option>
              <option value={21}>21</option>
              <option value={11}>11</option>
            </select>
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Jumlah court</span>
            <input
              type="number" min={1}
              className="w-full rounded-lg border border-gray-300 px-3 py-2"
              value={settings.courtCount}
              onChange={(e) => setSettings({ ...settings, courtCount: Number(e.target.value) })}
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Jumlah ronde</span>
            <input
              type="number" min={1}
              className="w-full rounded-lg border border-gray-300 px-3 py-2"
              value={settings.roundCount}
              onChange={(e) => setSettings({ ...settings, roundCount: Number(e.target.value) })}
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Poin menang</span>
            <input
              type="number"
              className="w-full rounded-lg border border-gray-300 px-3 py-2"
              value={settings.winPoints}
              onChange={(e) => setSettings({ ...settings, winPoints: Number(e.target.value) })}
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Poin kalah</span>
            <input
              type="number"
              className="w-full rounded-lg border border-gray-300 px-3 py-2"
              value={settings.lossPoints}
              onChange={(e) => setSettings({ ...settings, lossPoints: Number(e.target.value) })}
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Status</span>
            <select
              className="w-full rounded-lg border border-gray-300 px-3 py-2"
              value={settings.status}
              onChange={(e) => setSettings({ ...settings, status: e.target.value })}
            >
              <option value="active">Active</option>
              <option value="selesai">Selesai</option>
              <option value="draft">Draft</option>
            </select>
          </label>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            onClick={saveSettings}
            disabled={saving || busyText !== null}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--color-primary-hover)] disabled:opacity-50"
          >
            <Save className="h-4 w-4" /> Simpan
          </button>
          <button
            onClick={generateSlots}
            disabled={busyText !== null}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium hover:bg-gray-50 disabled:opacity-50"
          >
            <Grid3X3 className="h-4 w-4" /> Generate jadwal acak
          </button>
          <button
            onClick={recalculate}
            disabled={busyText !== null}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium hover:bg-gray-50 disabled:opacity-50"
          >
            <RefreshCw className="h-4 w-4" /> Hitung ulang status
          </button>
          <button
            onClick={resetEvent}
            disabled={busyText !== null}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-700 hover:bg-amber-100 disabled:opacity-50"
            title="Hapus semua pertandingan dan pemain, tim & pengaturan tetap dipertahankan"
          >
            <RotateCcw className="h-4 w-4" /> Reset Turnamen
          </button>
          <button
            onClick={deleteEvent}
            disabled={busyText !== null}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4" /> Hapus turnamen
          </button>
        </div>
      </section>

      <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 className="mb-4 text-lg font-semibold">Tim ({teams.length})</h2>
        <div className="mb-4 flex gap-2">
          <input
            className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm"
            placeholder="Nama tim baru"
            value={teamName}
            onChange={(e) => setTeamName(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") void addTeam(); }}
          />
          <button
            onClick={addTeam}
            disabled={busyText !== null}
            className="inline-flex items-center gap-1 rounded-lg bg-[var(--color-primary)] px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            <Plus className="h-4 w-4" /> Tambah
          </button>
        </div>
        <div className="space-y-2">
          {teams.map((team, i) => (
            <div key={team.id} className="flex items-center gap-2 rounded-lg border border-gray-100 bg-gray-50 p-2">
              <span className="w-7 text-center text-xs font-semibold text-gray-400">{i + 1}</span>
              {editTeamId === team.id ? (
                <input
                  autoFocus
                  className="flex-1 rounded border border-gray-300 px-2 py-1 text-sm"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                />
              ) : (
                <span className="flex-1 text-sm font-medium">{team.name}</span>
              )}
              {editTeamId === team.id ? (
                <button onClick={() => saveTeam(team.id)} disabled={busyText !== null} className="rounded p-1.5 text-green-600 hover:bg-green-50 disabled:opacity-50">
                  <Check className="h-4 w-4" />
                </button>
              ) : (
                <button
                  onClick={() => { setEditTeamId(team.id); setEditName(team.name); }}
                  className="rounded p-1.5 text-gray-500 hover:bg-gray-200"
                >
                  <Pencil className="h-4 w-4" />
                </button>
              )}
              <button onClick={() => deleteTeam(team.id, team.name)} disabled={busyText !== null} className="rounded p-1.5 text-red-500 hover:bg-red-50 disabled:opacity-50">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
          {teams.length === 0 && <p className="py-6 text-center text-sm text-gray-400">Belum ada tim.</p>}
        </div>
      </section>
    </div>
  );
}
