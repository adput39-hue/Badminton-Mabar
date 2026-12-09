"use client";

import { useState, useEffect } from "react";
import dynamic from "next/dynamic";
import { useToast } from "@/components/toast";
import { useApi, apiFetch } from "@/lib/api-store";
import type { ApiSchedule as Schedule, ApiAttendance as Attendance, ApiMember as Member, ApiMatch, ApiInternalPlayer } from "@/lib/api-types";
import { Plus, X, Calendar, MapPin, Users, Clock, CheckCircle2, Circle, XCircle, UserPlus, Grid3X3, DollarSign, Camera, Loader2, Pencil, Share2, Bell, CalendarCheck, Play, Trash2, ChevronDown, Check, ArrowLeft, CalendarPlus, Info, FileText } from "lucide-react";
import { LoadingOverlay } from "@/components/loading-overlay";
import ShuttlecockIcon from "@/components/shuttlecock-icon";
import { toTitleCase, toDateOnly, todayDateOnly } from "@/lib/utils";
import { LoadingSpinner } from "@/components/loading-spinner";

const PhotoboxModal = dynamic(
  () => import("@/components/photobox-modal").then((m) => m.PhotoboxModal),
  { ssr: false },
);

const statusStyle: Record<string, string> = {
planned: "bg-amber-50 text-amber-700 border-amber-200",
  lewat: "bg-gray-100 text-gray-500 border-gray-200",
  ongoing: "bg-[var(--color-primary-light)] text-[var(--color-primary)] border-[var(--color-primary-lighter)]",
  completed: "bg-gray-100 text-gray-500 border-gray-200",
  cancelled: "bg-red-50 text-red-600 border-red-200",
};

const dayNames = ["MIN", "SEN", "SEL", "RAB", "KAM", "JUM", "SAB"];
const monthNames = ["JAN", "FEB", "MAR", "APR", "MEI", "JUN", "JUL", "AGS", "SEP", "OKT", "NOV", "DES"];

function getDateBadge(dateStr: string) {
  const d = new Date(dateStr);
  return { day: dayNames[d.getDay()], date: d.getDate(), month: monthNames[d.getMonth()] };
}

function getDayLabel(dateStr: string) {
  if (!dateStr) return "";
  const d = new Date(dateStr + "T00:00:00");
  return dayNames[d.getDay()];
}

export default function SchedulesPage() {
  const { items: schedules, add: addSchedule, update: updateSchedule, remove: removeSchedule, loaded: schedulesLoaded } = useApi<Schedule>("schedules");
  const { items: members, loaded: membersLoaded } = useApi<Member>("members");
  const { items: attendances, add: addAtt, update: updateAtt, refresh: refreshAttendances, loaded: attendancesLoaded } = useApi<Attendance>("attendances");
  const { items: matches, loaded: matchesLoaded } = useApi<ApiMatch>("matches");
  const [showForm, setShowForm] = useState(false);
  const [showAtt, setShowAtt] = useState<string | null>(null);
  const [showPeserta, setShowPeserta] = useState<string | null>(null);
const [showTambahLap, setShowTambahLap] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [editCourtIdx, setEditCourtIdx] = useState<number | null>(null);
  const [photoboxFor, setPhotoboxFor] = useState<Schedule | null>(null);
  const [form, setForm] = useState({ title: "", date: "", location: "", max_participants: "", htm: "", htmInsidentil: "", cockPrice: "", notes: "" });
  const [courtsList, setCourtsList] = useState<{name: string; startTime: string; endTime: string}[]>([]);
  const [courtInput, setCourtInput] = useState({ name: "", startTime: "", endTime: "" });
const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState<"all" | "upcoming" | "ongoing" | "completed">("all");
  const [filterBusy, setFilterBusy] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [waSending, setWaSending] = useState<string | null>(null);
  const { toast } = useToast();

  async function sendWhatsApp(type: "jadwal" | "reminder", scheduleId: string) {
    if (waSending) return;
    const key = type + ":" + scheduleId;
    const target = type === "jadwal" ? "semua anggota" : "peserta jadwal";
    const okText = type === "jadwal" ? "Sebar jadwal ke semua anggota?" : "Kirim reminder ke peserta jadwal?";
    if (!window.confirm(okText)) return;
    setWaSending(key);
    try {
      const res = await fetch("/api/whatsapp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, scheduleId }),
      });
      const data = await res.json();
      if (res.ok && data.queued) {
        toast("success", `Masuk antrean: ${data.phoneTargets} penerima (${target}), ${data.noPhone} tanpa nomor`);
      } else if (res.ok && data.ok) {
        toast("success", `Terkirim ${data.sent} (${target}), ${data.noPhone} tanpa nomor, ${data.failed} gagal`);
      } else {
        toast("error", data.error || "Gagal mengirim WhatsApp");
      }
    } catch {
      toast("error", "Gagal mengirim WhatsApp");
    } finally {
      setWaSending(null);
    }
  }

const existingLocations = [...new Set(schedules.map((s) => s.location).filter(Boolean))] as string[];
  const usedSchedules = new Set(attendances.filter((a) => a.status !== "undangan").map((a) => a.scheduleId));

function openAdd() { setEditId(null); setForm({ title: "", date: "", location: "", max_participants: "", htm: "", htmInsidentil: "", cockPrice: "", notes: "" }); setCourtsList([]); setCourtInput({ name: "", startTime: "", endTime: "" }); setShowForm(true); }

  function openEdit(s: Schedule) {
    setEditId(s.id);
    const htmVal = s.htm ? String(s.htm).replace(/\B(?=(\d{3})+(?!\d))/g, '.') : "";
    const htmIns = s.htmInsidentil ? String(s.htmInsidentil).replace(/\B(?=(\d{3})+(?!\d))/g, '.') : "";
    let notesVal = s.notes || "";
    try { const parsed = JSON.parse(notesVal); const { gameMode, paidMembers, ...rest } = parsed; notesVal = Object.keys(rest).length ? JSON.stringify(rest) : ""; } catch {}
    setForm({ title: s.title, date: toDateOnly(s.date), location: s.location || "", max_participants: String(s.maxParticipants || ""), htm: htmVal, htmInsidentil: htmIns, cockPrice: s.cockPrice ? String(s.cockPrice) : "", notes: notesVal });
    try { setCourtsList(s.courts ? JSON.parse(s.courts) : []); } catch { setCourtsList([]); }
    setCourtInput({ name: "", startTime: "", endTime: "" });
    setShowForm(true);
  }

  function addCourt() {
    if (!courtInput.name.trim() || !courtInput.startTime || !courtInput.endTime) return;
    const prefix = courtInput.name.trim().match(/^L\./i) ? "" : "L.";
    setCourtsList([...courtsList, { name: prefix + courtInput.name.trim(), startTime: courtInput.startTime, endTime: courtInput.endTime }]);
    setCourtInput({ name: "", startTime: "", endTime: "" });
  }

  function removeCourt(idx: number) { setCourtsList(courtsList.filter((_, i) => i !== idx)); }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    if (!form.title.trim() || !form.date) return;
    setSaving(true);
    try {
      const payload = { title: form.title.trim(), date: form.date, location: form.location || null, maxParticipants: Number(form.max_participants) || 20, htm: form.htm === "" ? null : Number(form.htm.replace(/\D/g, '')), htmInsidentil: form.htmInsidentil === "" ? null : Number(form.htmInsidentil.replace(/\D/g, '')), cockPrice: form.cockPrice === "" ? 0 : Number(form.cockPrice.replace(/\D/g, '')), courts: courtsList.length > 0 ? JSON.stringify(courtsList) : null, notes: form.notes || null };
      if (editId) await updateSchedule(editId, payload);
      else await addSchedule(payload);
      toast("success", editId ? "Jadwal berhasil diperbarui" : "Jadwal berhasil dibuat");
      setShowForm(false);
    } catch (err) {
      toast("error", "Gagal: " + (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  function changeFilter(next: typeof filter) {
    if (filterBusy || next === filter) return;
    setFilterBusy(true);
    window.setTimeout(() => {
      setFilter(next);
      setFilterBusy(false);
    }, 450);
  }

  async function setStatus(id: string, s: Schedule["status"]) { await updateSchedule(id, { status: s }); }

  // Soft delete: tandai dibatalkan, data tetap di database (bisa dipulihkan manual)
  async function handleSoftDelete(id: string) {
    await updateSchedule(id, { status: "cancelled" });
    toast("success", "Jadwal dihapus — data tetap tersimpan di database (dibatalkan)");
  }

  // Simpan peserta dalam SATU request batch (presensi lama dipertahankan
  // lewat status yang dikirim picker) — jauh lebih cepat daripada
  // satu request per orang seperti sebelumnya.
  async function handleSelectParticipants(scheduleId: string, items: { memberId?: string | null; internalPlayerId?: string | null; status: Attendance["status"] }[]) {
    try {
      await apiFetch("/api/attendances/batch", {
        method: "POST",
        body: JSON.stringify({ scheduleId, attendances: items }),
      });
      await refreshAttendances();
      setShowPeserta(null);
      toast("success", "Peserta berhasil disimpan");
    } catch (err) {
      toast("error", "Gagal: " + (err as Error).message);
    }
  }

  async function handleAttendance(scheduleId: string, target: { memberId?: string | null; internalPlayerId?: string | null }, status: Attendance["status"]) {
    const att = attendances.find((a) => a.scheduleId === scheduleId && (target.memberId ? a.memberId === target.memberId : a.internalPlayerId === target.internalPlayerId));
    if (att) await updateAtt(att.id, { status, confirmedAt: new Date().toISOString() });
    else await addAtt({ scheduleId, memberId: target.memberId || null, internalPlayerId: target.internalPlayerId || null, status, confirmedAt: new Date().toISOString() });
  }

const today = todayDateOnly();
  // Soft delete: jadwal berstatus cancelled disembunyikan dari daftar, data tetap di database
  const visibleSchedules = schedules.filter((s) => s.status !== "cancelled");
  const upcoming = visibleSchedules.filter((s) => toDateOnly(s.date) >= today);
  const past = visibleSchedules.filter((s) => toDateOnly(s.date) < today || s.status === "completed");
  const upcomingCount = visibleSchedules.filter((s) => s.status === "planned" && toDateOnly(s.date) >= today).length;
  const ongoingCount = visibleSchedules.filter((s) => s.status === "ongoing").length;
  const completedCount = visibleSchedules.filter((s) => s.status === "completed").length;
  const filteredSchedules =
    filter === "upcoming" ? visibleSchedules.filter((s) => s.status === "planned" && toDateOnly(s.date) >= today)
    : filter === "ongoing" ? visibleSchedules.filter((s) => s.status === "ongoing")
    : filter === "completed" ? visibleSchedules.filter((s) => s.status === "completed")
    : visibleSchedules;
  const filterOptions = [
    { key: "all" as const, label: "Semua", count: visibleSchedules.length },
    { key: "upcoming" as const, label: "Akan Datang", count: upcomingCount },
    { key: "ongoing" as const, label: "Berlangsung", count: ongoingCount },
    { key: "completed" as const, label: "Selesai", count: completedCount },
  ];
  const selectedFilter = filterOptions.find((o) => o.key === filter) || filterOptions[0];

  if (!schedulesLoaded || !membersLoaded || !attendancesLoaded || !matchesLoaded) return <LoadingSpinner />;

  return (
      <div className="mx-auto max-w-6xl">
        <LoadingOverlay show={filterBusy} text="Memuat jadwal..." />
      <div className="relative mb-6">
        <ShuttlecockIcon size={100} className="pointer-events-none absolute -top-3 right-28 hidden rotate-12 text-[var(--color-primary)] opacity-10 lg:block" />
        <div className="relative flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--color-primary)] text-white shadow-sm">
              <Calendar className="h-6 w-6" />
            </span>
            <div>
              <h1 className="text-2xl font-extrabold text-gray-900">Jadwal Mabar</h1>
              <p className="mt-0.5 text-sm text-gray-500">Kelola jadwal main bareng, peserta, dan kehadiran</p>
            </div>
          </div>
          <button onClick={openAdd} className="inline-flex items-center gap-2 rounded-xl bg-[var(--color-primary)] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:bg-[var(--color-primary-hover)] hover:shadow-md"><Plus className="h-4 w-4" /> Buat Jadwal</button>
        </div>
        <div className="relative mt-5 max-w-xs">
          {filterOpen && (
            <button
              type="button"
              aria-hidden="true"
              tabIndex={-1}
              className="fixed inset-0 z-20 cursor-default"
              onClick={() => setFilterOpen(false)}
            />
          )}
          <button
            type="button"
            disabled={filterBusy}
            onClick={() => setFilterOpen((v) => !v)}
            className="relative z-30 flex w-full items-center justify-between rounded-full border border-gray-300 bg-white px-4 py-2.5 text-sm font-bold text-gray-700 shadow-sm disabled:opacity-50"
            aria-label="Filter status jadwal"
          >
            <span>{selectedFilter.label} ({selectedFilter.count})</span>
            <ChevronDown className={`h-4 w-4 text-gray-500 transition-transform ${filterOpen ? "rotate-180" : ""}`} />
          </button>
          {filterOpen && (
            <div className="absolute left-0 top-full z-30 mt-2 w-full overflow-hidden rounded-2xl border border-gray-200 bg-white py-1.5 shadow-xl">
              {filterOptions.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  disabled={filterBusy}
                  onClick={() => { setFilterOpen(false); changeFilter(opt.key); }}
                  className={`flex w-full items-center justify-between px-4 py-2.5 text-sm hover:bg-gray-50 disabled:opacity-50 ${filter === opt.key ? "font-bold text-[var(--color-primary)]" : "font-medium text-gray-700"}`}
                >
                  <span>{opt.label}</span>
                  <span className="flex items-center gap-2">
                    <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-bold text-gray-500">{opt.count}</span>
                    {filter === opt.key && <Check className="h-4 w-4" />}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {visibleSchedules.length === 0 ? (
        <div className="rounded-2xl border border-gray-200 bg-white px-6 py-16 text-center shadow-sm">
          <Calendar className="mx-auto h-10 w-10 text-gray-300" />
          <p className="mt-3 text-sm text-gray-500">Belum ada jadwal</p>
          <button onClick={openAdd} className="mt-3 text-sm font-medium text-[var(--color-primary)] hover:underline">Buat jadwal baru</button>
        </div>
      ) : (
        <div className="space-y-4">
          {filter !== "all" && filteredSchedules.length === 0 && (
            <p className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-10 text-center text-sm text-gray-400">Tidak ada jadwal pada kategori ini.</p>
          )}
{(filter === "all" ? upcoming : filteredSchedules).map((s) => (
            <ScheduleCard key={s.id} schedule={s} onStatus={setStatus} onDelete={handleSoftDelete}
              pesertaCount={attendances.filter((a) => a.scheduleId === s.id).length}
              hadirCount={attendances.filter((a) => a.scheduleId === s.id && a.status === "hadir").length}
              onPilihPeserta={() => setShowPeserta(s.id)}
              onAttend={() => setShowAtt(s.id)}
              onEdit={() => openEdit(s)} isUsed={usedSchedules.has(s.id)} hasMatches={matches.some((m) => m.scheduleId === s.id)}
              onPhotobox={() => setPhotoboxFor(s)}
              waSending={waSending}
              onSendJadwal={() => sendWhatsApp("jadwal", s.id)}
              onSendReminder={() => sendWhatsApp("reminder", s.id)} />
          ))}
          {filter === "all" && past.length > 0 && <h2 className="pt-4 text-sm font-semibold text-gray-400 uppercase tracking-wider">Riwayat</h2>}
          {filter === "all" && past.map((s) => (
            <ScheduleCard key={s.id} schedule={s} onStatus={setStatus} onDelete={handleSoftDelete}
              pesertaCount={attendances.filter((a) => a.scheduleId === s.id).length}
              hadirCount={attendances.filter((a) => a.scheduleId === s.id && a.status === "hadir").length}
              onPilihPeserta={() => setShowPeserta(s.id)}
              onAttend={() => setShowAtt(s.id)}
              onEdit={() => openEdit(s)} isUsed={usedSchedules.has(s.id)} hasMatches={matches.some((m) => m.scheduleId === s.id)}
              onPhotobox={() => setPhotoboxFor(s)}
              waSending={waSending}
              onSendJadwal={() => sendWhatsApp("jadwal", s.id)}
              onSendReminder={() => sendWhatsApp("reminder", s.id)} />
          ))}
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-[var(--color-bg)] px-4 py-4 sm:px-6 sm:py-6">
          <div className="relative mx-auto w-full max-w-6xl">
            <button type="button" onClick={() => setShowForm(false)} className="inline-flex items-center gap-1.5 text-sm font-semibold text-gray-600 hover:text-gray-900">
              <ArrowLeft className="h-4 w-4" /> Jadwal Mabar
            </button>
            <div className="relative mt-3 flex items-center gap-3">
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--color-primary)] text-white shadow-sm">
                <CalendarPlus className="h-6 w-6" />
              </span>
              <div>
                <h2 className="text-2xl font-extrabold text-gray-900">Buat / Edit Jadwal</h2>
                <p className="mt-0.5 text-sm text-gray-500">Buat jadwal main bareng, atur lapangan, kuota, dan biaya peserta.</p>
              </div>
              <ShuttlecockIcon size={90} className="pointer-events-none absolute right-0 top-0 hidden rotate-12 text-[var(--color-primary)] opacity-10 md:block" />
            </div>
            <form onSubmit={handleSubmit} className="mt-6 grid items-start gap-5 lg:grid-cols-[1fr_320px]">
              <div className="min-w-0 space-y-5">
              <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
                <div className="mb-4 flex items-center gap-2">
                  <Info className="h-5 w-5 text-[var(--color-primary)]" />
                  <h3 className="text-base font-bold text-gray-900">Informasi Jadwal</h3>
                </div>
              <div><label className="block text-sm font-bold text-gray-800">Judul Jadwal <span className="text-red-500">*</span></label><input value={form.title} onChange={(e) => setForm({ ...form, title: toTitleCase(e.target.value) })} required className="mt-1.5 w-full rounded-xl border border-gray-200 px-4 py-2.5 text-sm shadow-sm focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/10" placeholder="Mabar Senin" /></div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-bold text-gray-800">Tanggal <span className="text-red-500">*</span></label>
                  <div className="relative mt-1.5">
                    <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} required className="w-full rounded-xl border border-gray-200 px-4 py-2.5 text-sm shadow-sm focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/10" />
                    {form.date && (
                      <div className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md bg-[var(--color-primary-light)] px-2 py-0.5 text-xs font-bold text-[var(--color-primary)]">
                        {getDayLabel(form.date)}
                      </div>
                    )}
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-800">Lokasi <span className="text-red-500">*</span></label>
                  <input value={form.location} onChange={(e) => setForm({ ...form, location: toTitleCase(e.target.value) })} list="location-list" className="mt-1.5 w-full rounded-xl border border-gray-200 px-4 py-2.5 text-sm shadow-sm focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/10" placeholder="GOR ABC" />
                  <datalist id="location-list">
                    {existingLocations.map((loc) => <option key={loc} value={loc} />)}
                  </datalist>
                </div>
              </div>
              </div>

              <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
                <div className="mb-4 flex items-center gap-2">
                  <Users className="h-5 w-5 text-[var(--color-primary)]" />
                  <h3 className="text-base font-bold text-gray-900">Peserta &amp; Biaya</h3>
                </div>
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div><label className="block text-sm font-medium text-gray-700">Max Peserta</label><input type="number" value={form.max_participants} onChange={(e) => setForm({ ...form, max_participants: e.target.value })} min={2} className="mt-1.5 w-full rounded-xl border border-gray-200 px-4 py-2.5 text-sm shadow-sm focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/10" placeholder="0" /></div>
                <div><label className="block text-sm font-medium text-gray-700">HTM Member (Rp)</label><input type="text" value={form.htm} onChange={(e) => setForm({ ...form, htm: e.target.value.replace(/\D/g, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.') })} className="mt-1.5 w-full rounded-xl border border-gray-200 px-4 py-2.5 text-sm shadow-sm focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/10" placeholder="0" /></div>
                <div><label className="block text-sm font-medium text-gray-700">HTM Insidentil (Rp)</label><input type="text" value={form.htmInsidentil} onChange={(e) => setForm({ ...form, htmInsidentil: e.target.value.replace(/\D/g, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.') })} className="mt-1.5 w-full rounded-xl border border-gray-200 px-4 py-2.5 text-sm shadow-sm focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/10" placeholder="0" /></div>
                <div><label className="block text-sm font-medium text-gray-700">Harga Cock (Rp)</label><input type="text" value={form.cockPrice} onChange={(e) => setForm({ ...form, cockPrice: e.target.value.replace(/\D/g, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.') })} className="mt-1.5 w-full rounded-xl border border-gray-200 px-4 py-2.5 text-sm shadow-sm focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/10" placeholder="0" /></div>
              </div>

              </div>

              {/* Lapangan */}
              <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
                <div className="mb-3 flex items-center gap-2">
                  <Grid3X3 className="h-5 w-5 text-[var(--color-primary)]" />
                  <h3 className="text-base font-bold text-gray-900">Lapangan <span className="text-red-500">*</span></h3>
                  <span className="ml-auto rounded-full bg-[var(--color-primary)]/10 px-2.5 py-1 text-xs font-bold text-[var(--color-primary)]">{courtsList.length} Lapangan</span>
                </div>
                {courtsList.length > 0 && (
                  <div className="mb-3 max-h-[180px] space-y-2 overflow-y-auto">
                    {courtsList.map((c, i) => (
                      <div key={i} className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2.5">
                        <span className="flex items-center gap-1.5 rounded-lg bg-[var(--color-primary)]/10 px-3 py-1.5 text-sm font-bold text-[var(--color-primary)]"><Grid3X3 className="h-3.5 w-3.5" />{c.name}</span>
                        <span className="flex flex-1 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700"><Clock className="h-4 w-4 text-gray-400" />{c.startTime.slice(0,5)} – {c.endTime.slice(0,5)}</span>
                        <div className="flex items-center gap-1">
                          {editId && usedSchedules.has(editId) ? (
                            <button type="button" onClick={() => { setCourtInput({ name: c.name, startTime: c.startTime, endTime: c.endTime }); setEditCourtIdx(i); setShowTambahLap(true); }} className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-gray-700" title="Edit lapangan">
                              <Pencil className="h-4 w-4" />
                            </button>
                          ) : (
                            <button type="button" onClick={() => removeCourt(i)} className="rounded-lg p-2 text-red-500 hover:bg-red-50" title="Hapus lapangan"><Trash2 className="h-4 w-4" /></button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                <button type="button" onClick={() => { setCourtInput({ name: "", startTime: "", endTime: "" }); setEditCourtIdx(null); setShowTambahLap(true); }} className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-gray-300 px-4 py-2.5 text-sm text-gray-500 transition-all hover:border-[var(--color-primary)] hover:text-[var(--color-primary)]">
                  <Plus className="h-4 w-4" /> Tambah Lapangan
                </button>
              </div>
              <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
                <div className="mb-3 flex items-center gap-2">
                  <FileText className="h-5 w-5 text-[var(--color-primary)]" />
                  <h3 className="text-base font-bold text-gray-900">Catatan</h3>
                </div>
                <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: toTitleCase(e.target.value) })} className="w-full rounded-xl border border-gray-200 px-4 py-2.5 text-sm shadow-sm focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/10" rows={3} placeholder="Contoh: main bareng rutin, dresscode, dll..." />
              </div>
              </div>

              <aside className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5 lg:sticky lg:top-4">
                <div className="mb-2 flex items-center gap-2">
                  <Calendar className="h-5 w-5 text-[var(--color-primary)]" />
                  <h3 className="text-base font-bold text-gray-900">Ringkasan Jadwal</h3>
                </div>
                <dl className="divide-y divide-gray-100 text-sm">
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-gray-500">Judul</dt>
                    <dd className="text-right font-semibold text-gray-900">{form.title || "—"}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-gray-500">Tanggal</dt>
                    <dd className="text-right font-semibold text-gray-900">{form.date ? new Date(form.date + "T00:00:00").toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) : "—"}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-gray-500">Lokasi</dt>
                    <dd className="text-right font-semibold text-gray-900">{form.location || "—"}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-gray-500">Lapangan</dt>
                    <dd><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">{courtsList.length} Lapangan</span></dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-gray-500">Waktu Main</dt>
                    <dd className="text-right font-semibold text-gray-900">{[...new Set(courtsList.map((c) => `${c.startTime.slice(0, 5)} – ${c.endTime.slice(0, 5)}`))].join(", ") || "—"}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-gray-500">Max Peserta</dt>
                    <dd className="text-right font-semibold text-gray-900">{form.max_participants ? `${form.max_participants} Orang` : "—"}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-gray-500">HTM Member</dt>
                    <dd className="text-right font-semibold text-gray-900">{form.htm ? `Rp ${form.htm}` : "—"}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-gray-500">HTM Insidentil</dt>
                    <dd className="text-right font-semibold text-gray-900">{form.htmInsidentil ? `Rp ${form.htmInsidentil}` : "—"}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-gray-500">Harga Cock</dt>
                    <dd className="text-right font-semibold text-gray-900">{`Rp ${form.cockPrice || "0"}`}</dd>
                  </div>
                </dl>
                <div className="mt-4 flex gap-3">
                  <button type="button" onClick={() => setShowForm(false)} disabled={saving} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-gray-200 bg-white px-5 py-2.5 text-sm font-bold text-gray-600 shadow-sm hover:bg-gray-50 disabled:opacity-50"><X className="h-4 w-4" /> Batal</button>
                  <button type="submit" disabled={saving} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--color-primary)] px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-[var(--color-primary-hover)] hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed"><Check className="h-4 w-4" />{saving ? "Menyimpan..." : (editId ? "Simpan" : "Buat")}</button>
                </div>
              </aside>
            </form>
          </div>
        </div>
      )}

      {/* Modal Tambah/Edit Lapangan */}
      {showTambahLap && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-gray-900">{editCourtIdx !== null ? "Edit Lapangan" : "Tambah Lapangan"}</h3>
              <button onClick={() => setShowTambahLap(false)} className="rounded-lg p-1 text-gray-400 hover:bg-gray-100"><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-gray-700">Nama (angka/huruf)</label>
                <input value={editCourtIdx !== null ? courtInput.name.replace(/^L\./i, "") : courtInput.name}
                  onChange={(e) => setCourtInput({ ...courtInput, name: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-gray-200 px-4 py-2 text-sm shadow-sm focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/10" placeholder="1, A" />
                {courtInput.name.trim() && (
                  <p className="mt-1 text-xs text-[var(--color-primary)] font-medium">Preview: L.{courtInput.name.trim().replace(/^L\./i, "")}</p>
                )}
              </div>
              {editCourtIdx === null && (
                <div className="grid grid-cols-2 gap-2">
                  <div><label className="block text-xs font-medium text-gray-700">Jam Mulai</label><input type="time" value={courtInput.startTime} onChange={(e) => setCourtInput({ ...courtInput, startTime: e.target.value })} className="mt-1 w-full rounded-xl border border-gray-200 px-4 py-2 text-sm shadow-sm focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/10" /></div>
                  <div><label className="block text-xs font-medium text-gray-700">Jam Selesai</label><input type="time" value={courtInput.endTime} onChange={(e) => setCourtInput({ ...courtInput, endTime: e.target.value })} className="mt-1 w-full rounded-xl border border-gray-200 px-4 py-2 text-sm shadow-sm focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/10" /></div>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowTambahLap(false)} className="rounded-xl border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50">Batal</button>
                <button type="button" disabled={editCourtIdx === null && (!courtInput.startTime || !courtInput.endTime)}
                  onClick={() => {
                    if (editCourtIdx !== null) {
                      const updated = [...courtsList];
                      updated[editCourtIdx] = { ...updated[editCourtIdx], name: courtInput.name.match(/^L\./i) ? courtInput.name : "L." + courtInput.name };
                      setCourtsList(updated);
                    } else { addCourt(); }
                    setShowTambahLap(false);
                  }}
                  className="rounded-xl bg-[var(--color-primary)] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[var(--color-primary-hover)] disabled:opacity-40">{editCourtIdx !== null ? "Simpan" : "Tambah"}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showPeserta && (
        <SelectParticipantsModal
          scheduleId={showPeserta}
          members={members}
          currentAtts={attendances.filter((a) => a.scheduleId === showPeserta)}
          onSave={(items) => handleSelectParticipants(showPeserta, items)}
          onClose={() => setShowPeserta(null)} />
      )}

      {showAtt && (
        <AttendanceModal
          scheduleId={showAtt}
          members={members}
          attendances={attendances.filter((a) => a.scheduleId === showAtt)}
          onChangeStatus={(target, status) => handleAttendance(showAtt, target, status)}
          onClose={() => setShowAtt(null)} />
      )}

      {photoboxFor && (
        <PhotoboxModal
          scheduleId={photoboxFor.id}
          title={photoboxFor.title}
          dateLabel={getDateBadge(photoboxFor.date).date + " " + getDateBadge(photoboxFor.date).month}
          onClose={() => setPhotoboxFor(null)} />
      )}
    </div>
  );
}

function ScheduleCard({ schedule, onStatus, onDelete, pesertaCount, hadirCount, onPilihPeserta, onAttend, onEdit, isUsed, hasMatches, onPhotobox, waSending, onSendJadwal, onSendReminder }: {
  schedule: Schedule; onStatus: (id: string, s: Schedule["status"]) => void; onDelete: (id: string) => void;
  pesertaCount: number; hadirCount: number; onPilihPeserta: () => void; onAttend: () => void; onEdit: () => void; isUsed: boolean; hasMatches: boolean; onPhotobox: () => void;
  waSending: string | null; onSendJadwal: () => void; onSendReminder: () => void;
}) {
const d = toDateOnly(schedule.date);
  const today = todayDateOnly();
  const isUpcoming = d >= today;
  const badge = getDateBadge(schedule.date);
  const progress = Math.round((hadirCount / schedule.maxParticipants) * 100);
  const full = hadirCount >= schedule.maxParticipants;

  const iconBtnClass = "flex w-[54px] flex-col items-center gap-1 rounded-xl border border-gray-200 bg-white px-1 py-2 text-gray-600 transition-all hover:bg-gray-50 hover:shadow-sm disabled:opacity-50";
  const iconLabelClass = "text-[10px] font-semibold leading-none";

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm transition-all hover:shadow-md sm:p-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 flex-1 gap-3 sm:gap-4">
          <div className="flex h-[72px] w-14 flex-shrink-0 flex-col items-center justify-center rounded-xl bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-primary-hover)] text-white sm:h-[84px] sm:w-16">
            <span className="text-[11px] font-extrabold tracking-wide">{badge.day}</span>
            <span className="text-2xl font-black leading-none">{badge.date}</span>
            <span className="text-[10px] font-extrabold tracking-wide">{badge.month}</span>
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-lg font-extrabold text-gray-900 sm:text-xl">{schedule.title}</h3>
            <span className={`mt-1.5 inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${statusStyle[schedule.status === "planned" ? (isUpcoming ? "planned" : "lewat") : schedule.status]}`}>{schedule.status === "planned" ? (isUpcoming ? "Akan Datang" : "Terlewat") : schedule.status === "ongoing" ? "Berlangsung" : schedule.status === "completed" ? "Selesai" : "Dibatalkan"}</span>
            <div className="mt-2 space-y-1 text-sm text-gray-600">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                {schedule.startTime && <span className="inline-flex items-center gap-1.5"><Clock className="h-3.5 w-3.5 text-gray-400" />{schedule.startTime.slice(0, 5)} - {schedule.endTime?.slice(0,5) || ""}</span>}
                {schedule.location && <span className="inline-flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-gray-400" />{schedule.location}</span>}
                {schedule.htm ? <span className="inline-flex items-center gap-1.5 font-bold text-[var(--color-primary)]"><DollarSign className="h-3.5 w-3.5" />Rp {schedule.htm.toLocaleString("id-ID")}</span> : null}
              </div>
              {schedule.courts && (() => { try {
                const courts = JSON.parse(schedule.courts) as {name:string;startTime:string;endTime:string}[];
                return courts.length > 0 && <div className="flex items-center gap-1.5"><Grid3X3 className="h-3.5 w-3.5 shrink-0 text-gray-400" /><span className="truncate">{courts.map(c => `${c.name} (${c.startTime.slice(0,5)}-${c.endTime.slice(0,5)})`).join(", ")}</span></div>;
              } catch { return null; }})()}
            </div>
            <div className="mt-3 flex items-center gap-2">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-gray-100">
                <div className={`h-full rounded-full transition-all ${full ? "bg-amber-500" : "bg-[var(--color-primary)]"}`} style={{ width: `${Math.min(progress, 100)}%` }} />
              </div>
              <span className="whitespace-nowrap text-xs font-medium text-gray-500">{hadirCount}/{schedule.maxParticipants} {full ? "Penuh" : "Terisi"}</span>
            </div>
            <p className="mt-1 text-xs text-gray-400">{pesertaCount} peserta terdaftar</p>
          </div>
        </div>
        <div className="flex flex-col gap-3 lg:items-end">
          <div className="flex flex-wrap gap-1.5 lg:justify-end">
            {schedule.status !== "cancelled" && (
              <button onClick={onEdit} className={iconBtnClass}>
                <Pencil className="h-[18px] w-[18px]" /><span className={iconLabelClass}>Edit</span>
              </button>
            )}
            <button onClick={onPilihPeserta} className={iconBtnClass}>
              <UserPlus className="h-[18px] w-[18px]" /><span className={iconLabelClass}>Peserta</span>
            </button>
            <button onClick={onAttend} className={iconBtnClass}>
              <CalendarCheck className="h-[18px] w-[18px]" /><span className={iconLabelClass}>Absen</span>
            </button>
            <button onClick={onSendJadwal} disabled={waSending !== null} className={iconBtnClass}>
              {waSending === "jadwal:" + schedule.id ? <Loader2 className="h-[18px] w-[18px] animate-spin" /> : <Share2 className="h-[18px] w-[18px]" />}
              <span className={iconLabelClass}>Sebar</span>
            </button>
            <button onClick={onSendReminder} disabled={waSending !== null} className={iconBtnClass}>
              {waSending === "reminder:" + schedule.id ? <Loader2 className="h-[18px] w-[18px] animate-spin" /> : <Bell className="h-[18px] w-[18px]" />}
              <span className={iconLabelClass}>Reminder</span>
            </button>
            <button onClick={onPhotobox} className={iconBtnClass}>
              <Camera className="h-[18px] w-[18px]" /><span className={iconLabelClass}>Photobox</span>
            </button>
          </div>
          <div className="flex items-center gap-2 lg:justify-end">
            {isUpcoming && schedule.status === "planned" && !hasMatches && <>
              <button onClick={() => onStatus(schedule.id, "ongoing")} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--color-primary-light)] px-4 py-2.5 text-sm font-bold text-[var(--color-primary)] transition-all hover:bg-[var(--color-primary-lighter)] hover:shadow-sm lg:flex-none"><Play className="h-4 w-4" />Mulai</button>
              <button onClick={() => onStatus(schedule.id, "cancelled")} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-red-50 px-4 py-2.5 text-sm font-bold text-red-600 transition-all hover:bg-red-100 lg:flex-none"><Trash2 className="h-4 w-4" />Batal</button>
            </>}
            {(schedule.status === "ongoing" || (schedule.status === "planned" && !isUpcoming)) && (
              <button onClick={() => onStatus(schedule.id, "completed")} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gray-800 px-4 py-2.5 text-sm font-bold text-white transition-all hover:bg-gray-700 hover:shadow-sm lg:flex-none">
                <CheckCircle2 className="h-4 w-4" />Selesai
              </button>
            )}
            {schedule.status !== "cancelled" && (isUsed ? <span className="rounded-xl p-2 text-gray-300 cursor-not-allowed" title="Jadwal sudah digunakan"><X className="h-4 w-4" /></span> : (
              <button
                onClick={() => {
                  if (window.confirm(`Hapus jadwal "${schedule.title}"?\n\nJadwal akan dibatalkan dan disembunyikan dari daftar. Data tetap tersimpan di database dan bisa dipulihkan bila perlu.`)) onDelete(schedule.id);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-50 px-3 py-2.5 text-sm font-bold text-red-600 transition-all hover:bg-red-100"
                title="Hapus jadwal"
              >
                <Trash2 className="h-4 w-4" /> Hapus
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

type ParticipantItem = { memberId?: string | null; internalPlayerId?: string | null; status: Attendance["status"] };

function SelectParticipantsModal({ members, currentAtts, onSave, onClose }: {
  scheduleId: string; members: Member[]; currentAtts: Attendance[];
  onSave: (items: ParticipantItem[]) => Promise<void>; onClose: () => void;
}) {
  const { toast } = useToast();
  const [tab, setTab] = useState<"anggota" | "manual">("anggota");
  const [search, setSearch] = useState("");
  const [focused, setFocused] = useState(false);
  const [saving, setSaving] = useState(false);
  const [internalPlayers, setInternalPlayers] = useState<ApiInternalPlayer[]>([]);
  const [ipLoading, setIpLoading] = useState(true);
  const [ipSearch, setIpSearch] = useState("");
  const [manual, setManual] = useState({ name: "", cls: "D", gender: "L" });
  const [manualBusy, setManualBusy] = useState(false);
  const [manualError, setManualError] = useState("");

  // Kunci terpilih: "m:<memberId>" (anggota) atau "i:<internalPlayerId>" (Turn Int).
  // Nilai = status absensi saat ini, supaya yang sudah hadir tidak ter-reset saat disimpan ulang.
  const [selected, setSelected] = useState<Map<string, Attendance["status"]>>(() => {
    const map = new Map<string, Attendance["status"]>();
    currentAtts.forEach((a) => {
      if (a.memberId) map.set(`m:${a.memberId}`, a.status);
      else if (a.internalPlayerId) map.set(`i:${a.internalPlayerId}`, a.status);
    });
    return map;
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await apiFetch<ApiInternalPlayer[]>("/api/internal/players");
        if (!cancelled) setInternalPlayers(data);
      } catch { /* tab Manual tetap bisa dipakai untuk tambah manual */ }
      finally { if (!cancelled) setIpLoading(false); }
    })();
    return () => { cancelled = true; };
  }, []);

  const internal = members.filter((m) => m.type === "1" || !m.type);

  const filtered = internal.filter((m) => {
    const q = search.toLowerCase();
    return m.name.toLowerCase().includes(q) || m.class.toLowerCase().includes(q);
  });
  const filteredIp = internalPlayers.filter((p) => {
    const q = ipSearch.toLowerCase();
    return !q || p.name.toLowerCase().includes(q) || p.class.toLowerCase().includes(q);
  });

  function toggle(key: string) {
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(key)) next.delete(key);
      else next.set(key, "undangan");
      return next;
    });
  }

  function resolveSelected(key: string) {
    if (key.startsWith("m:")) {
      const m = members.find((x) => x.id === key.slice(2));
      return m ? { key, name: m.name, sub: `Kelas ${m.class}`, badge: "Anggota" } : null;
    }
    const p = internalPlayers.find((x) => x.id === key.slice(2));
    return p ? { key, name: p.name, sub: `Kelas ${p.class} • ${p.gender === "P" ? "Perempuan" : "Laki-laki"}`, badge: "Manual" } : null;
  }
  const selectedList = Array.from(selected.keys()).map(resolveSelected).filter((x): x is NonNullable<typeof x> => Boolean(x));

  async function addManual() {
    const name = manual.name.trim();
    if (!name || manualBusy) return;
    setManualBusy(true);
    setManualError("");
    try {
      const created = await apiFetch<ApiInternalPlayer & { reused?: boolean }>("/api/internal/players", {
        method: "POST",
        body: JSON.stringify({ name, class: manual.cls, gender: manual.gender }),
      });
      setInternalPlayers((prev) => (prev.some((p) => p.id === created.id) ? prev : [created, ...prev]));
      setSelected((prev) => { const next = new Map(prev); next.set(`i:${created.id}`, "undangan"); return next; });
      setManual({ name: "", cls: "D", gender: "L" });
      toast("success", created.reused ? `"${created.name}" sudah ada — langsung ditambahkan` : `"${created.name}" ditambahkan`);
    } catch (e) {
      const raw = (e as Error).message || "Gagal menambahkan pemain";
      const jsonStart = raw.indexOf("{");
      let msg = raw.replace(/^API error: \d+ POST \/api\/internal\/players - /, "");
      if (jsonStart >= 0) {
        try { const parsed = JSON.parse(raw.slice(jsonStart)); if (parsed.error) msg = String(parsed.error); } catch { /* pakai pesan di atas */ }
      }
      setManualError(msg);
    } finally {
      setManualBusy(false);
    }
  }

  async function handleSave() {
    if (saving) return;
    setSaving(true);
    try {
      const items: ParticipantItem[] = Array.from(selected.entries()).map(([key, status]) =>
        key.startsWith("m:") ? { memberId: key.slice(2), status } : { internalPlayerId: key.slice(2), status }
      );
      await onSave(items);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4 backdrop-blur-sm">
      <div className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <h2 className="text-lg font-bold text-gray-900">Pilih Peserta</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100"><X className="h-5 w-5" /></button>
        </div>
        <div className="border-b border-gray-100 px-6 pt-3">
          <div className="flex gap-1 rounded-xl bg-gray-100 p-1">
            <button type="button" onClick={() => setTab("anggota")} className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${tab === "anggota" ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-700"}`}>Anggota</button>
            <button type="button" onClick={() => setTab("manual")} className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${tab === "manual" ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-700"}`}>Manual / Turn Int</button>
          </div>
        </div>
        {tab === "anggota" ? (
        <div className="px-6 py-4">
          <div className="relative">
            <input value={search} onChange={(e) => setSearch(e.target.value)} onFocus={() => setFocused(true)} onBlur={() => setTimeout(() => setFocused(false), 150)}
              placeholder="Cari nama anggota..." className="w-full rounded-xl border border-gray-200 px-4 py-2.5 text-sm shadow-sm focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/10" />
            {search && focused && (
              <div className="absolute left-0 right-0 top-full z-10 mt-1 max-h-48 overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-lg">
                {filtered.map((m) => {
                  const isSel = selected.has(`m:${m.id}`);
                  return (
                    <button key={m.id} type="button" onMouseDown={(e) => { e.preventDefault(); toggle(`m:${m.id}`); }}
                      className={`flex w-full items-center gap-3 px-4 py-2.5 text-sm transition-colors hover:bg-[var(--color-primary-light)] ${isSel ? "bg-[var(--color-primary-light)]/50 text-[var(--color-primary)]" : "text-gray-700"}`}>
                      <div className={`flex h-4 w-4 items-center justify-center rounded border-2 ${isSel ? "border-[var(--color-primary)] bg-[var(--color-primary)]" : "border-gray-300"}`}>
                        {isSel && <svg className="h-2.5 w-2.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>}
                      </div>
                      <span>{m.name}</span>
                      <span className="ml-auto text-xs text-gray-400">Kelas {m.class}</span>
                    </button>
                  );
                })}
                {filtered.length === 0 && <p className="px-4 py-3 text-sm text-gray-400">Tidak ditemukan</p>}
              </div>
            )}
          </div>
        </div>
        ) : (
        <div className="space-y-3 px-6 py-4">
          <input value={ipSearch} onChange={(e) => setIpSearch(e.target.value)} placeholder="Cari pemain Turn Int..." className="w-full rounded-xl border border-gray-200 px-4 py-2.5 text-sm shadow-sm focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/10" />
          <div className="max-h-44 space-y-1 overflow-y-auto rounded-xl border border-gray-100 p-1">
            {ipLoading ? (
              <p className="flex items-center justify-center gap-2 px-3 py-4 text-sm text-gray-400"><Loader2 className="h-4 w-4 animate-spin" /> Memuat pemain Turn Int...</p>
            ) : filteredIp.length === 0 ? (
              <p className="px-3 py-4 text-center text-sm text-gray-400">Belum ada pemain Turn Int. Tambah lewat form di bawah.</p>
            ) : filteredIp.map((p) => {
              const isSel = selected.has(`i:${p.id}`);
              return (
                <button key={p.id} type="button" onClick={() => toggle(`i:${p.id}`)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors hover:bg-[var(--color-primary-light)] ${isSel ? "bg-[var(--color-primary-light)]/50 text-[var(--color-primary)]" : "text-gray-700"}`}>
                  <div className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border-2 ${isSel ? "border-[var(--color-primary)] bg-[var(--color-primary)]" : "border-gray-300"}`}>
                    {isSel && <svg className="h-2.5 w-2.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>}
                  </div>
                  <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
                  <span className="shrink-0 text-xs text-gray-400">Kelas {p.class} • {p.gender === "P" ? "P" : "L"}</span>
                  <span className="shrink-0 rounded-full bg-purple-50 px-2 py-0.5 text-[10px] font-bold text-purple-700">Insidentil</span>
                </button>
              );
            })}
          </div>
          <div className="rounded-xl border border-dashed border-gray-300 p-3">
            <p className="mb-2 text-xs font-bold text-gray-700">Tambah pemain manual (nama + class + gender)</p>
            <div className="flex flex-wrap gap-2">
              <input value={manual.name} onChange={(e) => setManual({ ...manual, name: toTitleCase(e.target.value) })} placeholder="Nama pemain" className="min-w-[140px] flex-1 rounded-xl border border-gray-200 px-3 py-2 text-sm shadow-sm focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/10" />
              <select value={manual.cls} onChange={(e) => setManual({ ...manual, cls: e.target.value })} className="rounded-xl border border-gray-200 px-2 py-2 text-sm shadow-sm focus:border-[var(--color-primary)]" aria-label="Class">
                {["A", "B", "C", "D", "E", "F", "G"].map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <select value={manual.gender} onChange={(e) => setManual({ ...manual, gender: e.target.value })} className="rounded-xl border border-gray-200 px-2 py-2 text-sm shadow-sm focus:border-[var(--color-primary)]" aria-label="Gender">
                <option value="L">Laki-laki</option>
                <option value="P">Perempuan</option>
              </select>
              <button type="button" onClick={addManual} disabled={manualBusy || !manual.name.trim()} className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--color-primary)] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[var(--color-primary-hover)] disabled:opacity-50">
                {manualBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Tambah
              </button>
            </div>
            {manualError && <p className="mt-2 text-xs text-red-500">{manualError}</p>}
          </div>
        </div>
        )}
        <div className="px-6 pb-2">
          <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Terpilih ({selected.size})</h4>
          {selected.size === 0 ? (
            <p className="py-4 text-center text-sm text-gray-400">Belum ada peserta dipilih</p>
          ) : (
            <div className="max-h-[220px] space-y-1 overflow-y-auto">
              {selectedList.map((s) => (
                <div key={s.key} className="flex items-center justify-between rounded-xl px-3 py-2.5 transition-colors hover:bg-gray-50">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--color-primary-light)] text-xs font-bold text-[var(--color-primary)]">{s.name.charAt(0)}</div>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-gray-900">{s.name}</span>
                      <span className="block truncate text-xs text-gray-400">{s.sub}</span>
                    </span>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${s.badge === "Manual" ? "bg-purple-50 text-purple-700" : "bg-blue-50 text-blue-700"}`}>{s.badge}</span>
                  </div>
                  <button type="button" onClick={() => toggle(s.key)} className="rounded-lg p-1 text-gray-400 hover:bg-red-50 hover:text-red-600"><X className="h-4 w-4" /></button>
                </div>
              ))}
              {selectedList.length < selected.size && <p className="px-3 py-2 text-center text-xs text-gray-400">Memuat nama pemain Turn Int...</p>}
            </div>
          )}
        </div>
        <div className="sticky bottom-0 flex items-center justify-between border-t border-gray-100 bg-white px-6 py-4">
          <p className="text-sm text-gray-500">{selected.size} peserta</p>
          <div className="flex gap-3">
            <button onClick={onClose} className="rounded-xl border border-gray-200 px-5 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50">Batal</button>
            <button onClick={handleSave} disabled={saving} className="rounded-xl bg-[var(--color-primary)] px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[var(--color-primary-hover)] hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed">{saving ? "Menyimpan..." : "Simpan"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function AttendanceModal({ scheduleId: _scheduleId, members, attendances, onChangeStatus, onClose }: {
  scheduleId: string; members: Member[]; attendances: Attendance[];
  onChangeStatus: (target: { memberId?: string | null; internalPlayerId?: string | null }, status: Attendance["status"]) => void; onClose: () => void;
}) {
  const [internalPlayers, setInternalPlayers] = useState<ApiInternalPlayer[]>([]);
  useEffect(() => {
    let cancelled = false;
    apiFetch<ApiInternalPlayer[]>("/api/internal/players").then((d) => { if (!cancelled) setInternalPlayers(d); }).catch(() => {});
    return () => { cancelled = true; };
  }, []);
  const hadir = attendances.filter((a) => a.status === "hadir").length;
  const tidakJadi = attendances.filter((a) => a.status === "tidak_jadi").length;
  const belum = attendances.filter((a) => a.status === "undangan").length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4 backdrop-blur-sm">
      <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <h2 className="text-lg font-bold text-gray-900">Absensi</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100"><X className="h-5 w-5" /></button>
        </div>
        <div className="flex gap-4 border-b border-gray-100 px-6 py-3 text-sm">
          <span className="font-medium text-[var(--color-primary)]">✅ Hadir {hadir}</span>
          <span className="font-medium text-red-500">❌ Tidak Jadi {tidakJadi}</span>
          <span className="font-medium text-gray-400">⏳ Belum {belum}</span>
        </div>
        <div className="flex-1 space-y-1 overflow-y-auto p-4">
          {attendances.length === 0 ? (
            <p className="py-8 text-center text-sm text-gray-500">Belum ada peserta. Pilih peserta dulu.</p>
          ) : attendances.map((att) => {
            const m = att.memberId ? members.find((x) => x.id === att.memberId) : undefined;
            const ip = att.internalPlayerId ? internalPlayers.find((x) => x.id === att.internalPlayerId) : undefined;
            const displayName = m?.name || ip?.name;
            if (!displayName) return null;

            return (
              <div key={att.id} className="flex items-center justify-between rounded-xl px-4 py-3 transition-colors hover:bg-gray-50">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-gray-900">{displayName}</span>
                  <span className="block text-xs text-gray-400">{m ? `Kelas ${m.class}` : `Kelas ${ip?.class || ""} • Insidentil`}</span>
                </span>
                <div className="flex gap-1">
                  {(["hadir", "tidak_jadi", "undangan"] as Attendance["status"][]).map((s) => (
                    <button key={s} onClick={() => onChangeStatus({ memberId: att.memberId, internalPlayerId: att.internalPlayerId }, s)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-all ${
                        att.status === s
                          ? s === "hadir" ? "bg-[var(--color-primary-light)] text-[var(--color-primary)] border-[var(--color-primary-lighter)] shadow-sm"
                            : s === "tidak_jadi" ? "bg-red-50 text-red-600 border-red-200 shadow-sm"
                            : "bg-gray-100 text-gray-500 border-gray-200 shadow-sm"
                          : "border-gray-200 text-gray-500 hover:bg-gray-50"
                      }`}>{s === "hadir" ? "Hadir" : s === "tidak_jadi" ? "Tidak Jadi" : "Belum"}</button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}


