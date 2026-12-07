"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-store";
import { useToast } from "@/components/toast";
import { Plus, Pencil, Trash2, Save, RefreshCw, Grid3X3, Check } from "lucide-react";
import type { TurnIntTabProps } from "./types";
import { todayDateOnly } from "@/lib/utils";

export function SetupTab({ detail, reload, onDeleted }: TurnIntTabProps & { onDeleted: () => void }) {
  const { toast } = useToast();
  const { tournament, teams } = detail;
  const [settings, setSettings] = useState({
    name: tournament.name,
    eventDate: tournament.eventDate || todayDateOnly(),
    targetScore: tournament.targetScore,
    courtCount: tournament.courtCount,
    roundCount: tournament.roundCount,
    winPoints: tournament.winPoints,
    lossPoints: tournament.lossPoints,
    status: tournament.status,
  });
  const [teamName, setTeamName] = useState("");
  const [editTeamId, setEditTeamId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSettings({
      name: tournament.name,
      eventDate: tournament.eventDate || todayDateOnly(),
      targetScore: tournament.targetScore,
      courtCount: tournament.courtCount,
      roundCount: tournament.roundCount,
      winPoints: tournament.winPoints,
      lossPoints: tournament.lossPoints,
      status: tournament.status,
    });
  }, [tournament]);

  async function saveSettings() {
    setSaving(true);
    try {
      await apiFetch(`/api/internal/${tournament.id}`, {
        method: "PUT",
        body: JSON.stringify(settings),
      });
      toast("success", "Pengaturan turnamen disimpan");
      await reload();
    } catch (e) {
      toast("error", "Gagal menyimpan: " + (e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function addTeam() {
    if (!teamName.trim()) return;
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
    }
  }

  async function saveTeam(id: string) {
    try {
      await apiFetch(`/api/internal/${tournament.id}/teams/${id}`, {
        method: "PUT",
        body: JSON.stringify({ name: editName }),
      });
      setEditTeamId(null);
      await reload();
    } catch (e) {
      toast("error", "Gagal mengubah tim: " + (e as Error).message);
    }
  }

  async function deleteTeam(id: string, name: string) {
    if (!window.confirm(`Hapus tim ${name}?`)) return;
    try {
      await apiFetch(`/api/internal/${tournament.id}/teams/${id}`, { method: "DELETE" });
      toast("success", "Tim dihapus");
      await reload();
    } catch (e) {
      toast("error", "Gagal menghapus tim: " + (e as Error).message);
    }
  }

  async function generateSlots() {
    if (!window.confirm("Generate jadwal acak (tim + kategori) sekarang? Pertandingan yang sudah terisi pemain/skor akan ditimpa.")) return;
    try {
      const res = await apiFetch<{ created: number; rounds: number }>(`/api/internal/${tournament.id}/generate`, {
        method: "POST",
        body: JSON.stringify({ force: true }),
      });
      toast("success", `${res.created} pertandingan dibuat dalam ${res.rounds} ronde. Tinggal pilih pemainnya di tab Pertandingan.`);
      await reload();
    } catch (e) {
      toast("error", "Gagal membuat jadwal: " + (e as Error).message);
    }
  }

  async function recalculate() {
    try {
      const res = await apiFetch<{ updated: number }>(`/api/internal/${tournament.id}/recalculate`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      toast("success", `${res.updated} status pertandingan diperbarui`);
      await reload();
    } catch (e) {
      toast("error", "Gagal menghitung ulang: " + (e as Error).message);
    }
  }

  async function deleteEvent() {
    if (!window.confirm(`Hapus seluruh turnamen "${tournament.name}" beserta datanya?`)) return;
    try {
      await apiFetch(`/api/internal/${tournament.id}`, { method: "DELETE" });
      toast("success", "Turnamen dihapus");
      onDeleted();
    } catch (e) {
      toast("error", "Gagal menghapus turnamen: " + (e as Error).message);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2">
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
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--color-primary-hover)] disabled:opacity-50"
          >
            <Save className="h-4 w-4" /> Simpan
          </button>
          <button
            onClick={generateSlots}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium hover:bg-gray-50"
          >
            <Grid3X3 className="h-4 w-4" /> Generate jadwal acak
          </button>
          <button
            onClick={recalculate}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium hover:bg-gray-50"
          >
            <RefreshCw className="h-4 w-4" /> Hitung ulang status
          </button>
          <button
            onClick={deleteEvent}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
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
            className="inline-flex items-center gap-1 rounded-lg bg-[var(--color-primary)] px-3 py-2 text-sm font-semibold text-white"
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
                <button onClick={() => saveTeam(team.id)} className="rounded p-1.5 text-green-600 hover:bg-green-50">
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
              <button onClick={() => deleteTeam(team.id, team.name)} className="rounded p-1.5 text-red-500 hover:bg-red-50">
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
