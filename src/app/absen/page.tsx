"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Loader2, CalendarDays, UserCheck, Search, X, Trophy, Clock, MapPin, Users, Sparkles, PartyPopper } from "lucide-react";
import type { ApiSchedule, ApiMember, ApiAttendance, ApiInternalPlayer } from "@/lib/api-types";
import { toDateOnly, todayDateOnly } from "@/lib/utils";

export default function AbsenPage() {
  const [pbId, setPbId] = useState("");
  const [reading, setReading] = useState(true);
  const [schedules, setSchedules] = useState<ApiSchedule[]>([]);
  const [members, setMembers] = useState<ApiMember[]>([]);
  const [attendances, setAttendances] = useState<ApiAttendance[]>([]);
  const [internalPlayers, setInternalPlayers] = useState<ApiInternalPlayer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selSched, setSelSched] = useState("");
  const [savingId, setSavingId] = useState("");
  const [doneId, setDoneId] = useState("");
  const [pbName, setPbName] = useState("");
  const [pbLogo, setPbLogo] = useState("");
  const [searchQ, setSearchQ] = useState("");
  const [confirmMember, setConfirmMember] = useState<{ id: string; name: string; cls: string; isInternal: boolean } | null>(null);
  const [thanksOpen, setThanksOpen] = useState(false);
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const openedOnceRef = useRef(false);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const p = q.get("pb") || q.get("pbId") || "";
    setPbId(p);
    setReading(false);
  }, []);

  const today = todayDateOnly();

  useEffect(() => {
    if (!pbId) return;
    fetch("/api/pbs")
      .then((r) => r.json())
      .then((list: { id: string; name: string; logoUrl?: string }[]) => {
        const pb = list.find((x) => x.id === pbId);
        if (pb) { setPbName(pb.name); if (pb.logoUrl) setPbLogo(pb.logoUrl); }
      })
      .catch(() => {});
  }, [pbId]);

  useEffect(() => {
    if (!pbId) return;
    let cancelled = false;
    (async () => {
      try {
        const [sRes, mRes, aRes, ipRes] = await Promise.all([
          fetch(`/api/schedules?pbId=${encodeURIComponent(pbId)}`),
          fetch(`/api/members?pbId=${encodeURIComponent(pbId)}`),
          fetch(`/api/attendances?pbId=${encodeURIComponent(pbId)}`),
          fetch(`/api/internal/players?pbId=${encodeURIComponent(pbId)}`).catch(() => null),
        ]);
        const scheds = await sRes.json() as ApiSchedule[];
        const mems = await mRes.json() as ApiMember[];
        const atts = await aRes.json() as ApiAttendance[];
        const ips = ipRes && ipRes.ok ? (await ipRes.json() as ApiInternalPlayer[]) : [];
        if (cancelled) return;
        setSchedules(scheds);
        setMembers(mems);
        setInternalPlayers(Array.isArray(ips) ? ips : []);
        setAttendances(atts);
        const todayScheds = scheds.filter((s) => toDateOnly(s.date) === today && s.status !== "cancelled");
        if (todayScheds.length === 1) setSelSched(todayScheds[0].id);
      } catch {
        if (!cancelled) setError("Gagal memuat data");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [pbId, today]);

  const todaySchedules = useMemo(
    () => schedules.filter((s) => toDateOnly(s.date) === today && s.status !== "cancelled"),
    [schedules, today]
  );

  useEffect(() => {
    if (!pbId || !selSched) return;
    const poll = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const aRes = await fetch(`/api/attendances?scheduleId=${encodeURIComponent(selSched)}`);
        const atts = await aRes.json() as ApiAttendance[];
        setAttendances((prev) => [...prev.filter((a) => a.scheduleId !== selSched), ...atts]);
      } catch {}
    }, 45000);
    return () => clearInterval(poll);
  }, [pbId, selSched]);

  useEffect(() => {
    const pb = schedules.find((s) => s.pbId === pbId);
    if (pb) setPbName(pb.title.split(" ")[0] || "");
  }, [schedules, pbId]);

  const selected = todaySchedules.find((s) => s.id === selSched);

  useEffect(() => {
    if (!loading && selected && !openedOnceRef.current) {
      openedOnceRef.current = true;
      setSearchModalOpen(true);
    }
  }, [loading, selected]);

  const participants = useMemo(() => {
    if (!selected) return [];
    return attendances
      .filter((a) => a.scheduleId === selected.id)
      .map((a) => {
        if (a.memberId) {
          const m = members.find((x) => x.id === a.memberId);
          return m ? { att: a, id: m.id, name: m.name, cls: m.class, isInternal: false } : null;
        }
        if (a.internalPlayerId) {
          const p = internalPlayers.find((x) => x.id === a.internalPlayerId);
          return p ? { att: a, id: p.id, name: p.name, cls: p.class, isInternal: true } : null;
        }
        return null;
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [selected, attendances, members, internalPlayers]);

  const confirmedIds = useMemo(
    () => new Set(participants.filter((p) => p.att.status === "hadir").map((p) => p.id)),
    [participants]
  );

  const filteredParticipants = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    if (!q) return participants;
    return participants.filter((p) =>
      p.name.toLowerCase().includes(q) ||
      p.cls.toLowerCase().includes(q)
    );
  }, [participants, searchQ]);

  function handleTapName(participant: { id: string; name: string; cls: string; isInternal: boolean }) {
    setError("");
    setSearchModalOpen(false);
    setConfirmMember(participant);
  }

  async function confirmHadir() {
    if (!selected || !confirmMember) return;
    const memberId = confirmMember.id;
    setConfirmMember(null);
    if (confirmedIds.has(memberId)) {
      setError("Nama ini sudah absen hadir.");
      return;
    }
    setSavingId(memberId);
    setError("");
    try {
      const existing = participants.find((p) => p.id === memberId)?.att;
      const res = existing
        ? await fetch(`/api/attendances/${existing.id}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: "hadir", confirmedAt: new Date().toISOString() }),
          })
        : await fetch("/api/attendances", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(confirmMember.isInternal ? { scheduleId: selected.id, internalPlayerId: memberId, status: "hadir", confirmedAt: new Date().toISOString() } : { scheduleId: selected.id, memberId, status: "hadir", confirmedAt: new Date().toISOString() }),
          });
        if (!res.ok) throw new Error("gagal simpan");
        const updated = await res.json() as ApiAttendance;
        setAttendances((prev) =>
          prev.some((a) => a.id === updated.id)
            ? prev.map((a) => (a.id === updated.id ? updated : a))
            : [updated, ...prev]
        );
        setDoneId(memberId);
        setTimeout(() => setDoneId(""), 1500);
        setThanksOpen(true);
    } catch {
      setError("Gagal menandai hadir. Coba lagi.");
    } finally {
      setSavingId("");
    }
  }

  if (reading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--color-bg)]">
        <Loader2 className="h-6 w-6 animate-spin text-[var(--color-primary)]" />
      </div>
    );
  }

  if (!pbId) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--color-bg)] px-4">
        <div className="w-full max-w-sm rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-red-50">
            <CalendarDays className="h-7 w-7 text-red-400" />
          </span>
          <h1 className="mt-3 text-lg font-bold text-gray-900">Absen Mabar</h1>
          <p className="mt-1 text-sm text-gray-500">QR tidak valid. Hubungi admin PB.</p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--color-bg)]">
        <Loader2 className="h-6 w-6 animate-spin text-[var(--color-primary)]" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--color-bg)]">
      <div className="relative overflow-hidden bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-primary-hover)] pb-20 pt-8">
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -top-16 -left-16 h-48 w-48 rounded-full bg-white/10 blur-3xl" />
          <div className="absolute -bottom-10 -right-10 h-40 w-40 rounded-full bg-white/5 blur-2xl" />
          <div className="absolute right-8 top-8 h-28 w-28 rounded-full border-2 border-white/15" />
          <div className="absolute left-10 bottom-2 h-20 w-20 rounded-full border border-white/10" />
          <div className="absolute right-16 bottom-10 h-12 w-12 rounded-full bg-white/10" />
        </div>
        <div className="relative mx-auto max-w-lg px-4 text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-white backdrop-blur-sm">
            <Sparkles className="h-3 w-3" /> QR Absensi
          </span>
          <div className="mx-auto mt-4 flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl bg-white/15 shadow-lg ring-1 ring-white/25 backdrop-blur-sm">
            {pbLogo ? <img src={pbLogo} alt="Logo" className="h-full w-full object-cover" onError={() => setPbLogo("")} /> : <Trophy className="h-8 w-8 text-white" />}
          </div>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Badminton Mabar</h1>
          <p className="mt-1 text-sm font-semibold text-white/80">{pbName || "PB"}</p>
          <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white/85 backdrop-blur-sm">
            <CalendarDays className="h-3.5 w-3.5" /> {new Date(today).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
          </p>
        </div>
      </div>

      <div className="relative mx-auto -mt-10 max-w-lg px-4">
        <div className="flex items-center justify-between rounded-2xl border border-gray-200 bg-white p-4 shadow-lg shadow-gray-200/50">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--color-primary-light)]">
              <Users className="h-5 w-5 text-[var(--color-primary)]" />
            </span>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Sudah Hadir</p>
              <p className="text-lg font-extrabold text-gray-900">
                {confirmedIds.size} <span className="text-xs font-medium text-gray-400">orang</span>
              </p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Total Peserta</p>
            <p className="text-lg font-extrabold text-gray-900">{participants.length}</p>
          </div>
        </div>
      </div>

      <div className="relative mx-auto max-w-lg px-4 py-5">
        {todaySchedules.length === 0 ? (
          <div className="rounded-2xl border border-gray-200 bg-white px-6 py-16 text-center shadow-sm">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-gray-100">
              <CalendarDays className="h-6 w-6 text-gray-300" />
            </div>
            <p className="mt-3 text-sm font-medium text-gray-500">Tidak ada jadwal mabar hari ini</p>
            <p className="mt-1 text-xs text-gray-400">Coba lagi besok, tetap semangat badmintonnya!</p>
          </div>
        ) : (
          <>
            {todaySchedules.length > 1 && (
              <div className="mb-4 space-y-2">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Pilih Jadwal</p>
                {todaySchedules.map((s) => (
                  <button key={s.id} onClick={() => setSelSched(s.id)}
                    className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-sm transition-all ${selSched === s.id ? "border-[var(--color-primary)] bg-[var(--color-primary-light)] font-semibold text-[var(--color-primary)]" : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"}`}>
                    <span>{s.title}</span>
                    {s.startTime && <span className="text-xs text-gray-400">{s.startTime.slice(0,5)}</span>}
                  </button>
                ))}
              </div>
            )}

            {selected && (
              <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
                <div className="relative border-b border-gray-100 bg-gradient-to-r from-[var(--color-primary)]/10 to-[var(--color-primary-light)] px-5 py-4">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white shadow-sm">
                      <Trophy className="h-5 w-5 text-[var(--color-primary)]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h2 className="truncate text-base font-bold text-gray-900">{selected.title}</h2>
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs text-gray-500">
                        {selected.location && (
                          <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" /> {selected.location}</span>
                        )}
                        {selected.startTime && (
                          <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" /> {selected.startTime.slice(0,5)}</span>
                        )}
                      </p>
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between border-b border-gray-100 px-5 py-3">
                  <span className="text-xs font-medium text-gray-500">Ketuk tombol untuk mencari namamu</span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-primary-light)] px-2.5 py-0.5 text-xs font-bold text-[var(--color-primary)]">
                    <UserCheck className="h-3 w-3" /> {confirmedIds.size} hadir
                  </span>
                </div>
                <div className="p-4">
                  <button onClick={() => { setSearchQ(""); setSearchModalOpen(true); }}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-primary-hover)] py-3.5 text-sm font-bold text-white shadow-lg shadow-[var(--color-primary)]/25 transition-all hover:opacity-95 active:scale-[0.98]">
                    <Search className="h-4 w-4" /> Cari Nama & Absen
                  </button>
                </div>
                {error && <p className="border-t border-gray-100 px-5 py-3 text-center text-xs text-red-500">{error}</p>}
              </div>
            )}
          </>
        )}
      </div>

      {searchModalOpen && selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
              <h2 className="text-base font-bold text-gray-900">Cari Namamu</h2>
              <button onClick={() => setSearchModalOpen(false)} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100"><X className="h-5 w-5" /></button>
            </div>
            <div className="border-b border-gray-100 p-4 pb-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <input
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder="Ketik nama..."
                  autoFocus
                  className="w-full rounded-xl border border-gray-200 bg-gray-50 py-3 pl-9 pr-3 text-sm text-gray-900 placeholder:text-gray-400 focus:border-[var(--color-primary)] focus:bg-white focus:outline-none"
                />
              </div>
            </div>
            <div className="flex-1 space-y-1 overflow-y-auto p-3">
              {searchQ.trim() === "" ? (
                <p className="py-8 text-center text-sm text-gray-400">Ketik nama untuk mencari peserta</p>
              ) : filteredParticipants.length === 0 ? (
                <p className="py-8 text-center text-sm text-gray-400">{participants.length === 0 ? "Belum ada peserta terdaftar" : "Tidak ditemukan"}</p>
              ) : (
                filteredParticipants.map((participant) => {
                  const isDone = doneId === participant.id;
                  const isSaving = savingId === participant.id;
                  const isConfirmed = confirmedIds.has(participant.id);
                  return (
                    <button key={participant.id} onClick={() => handleTapName(participant)} disabled={isSaving}
                      className={`flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left transition-all ${isConfirmed ? "bg-[var(--color-primary-light)]" : "bg-gray-50 hover:bg-[var(--color-primary-light)]"} disabled:opacity-60`}>
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${isConfirmed ? "bg-[var(--color-primary)] text-white" : "bg-white text-[var(--color-primary)] shadow-sm"}`}>{participant.name[0]}</span>
                      <span className="flex-1">
                        <span className="block text-sm font-medium text-gray-900">{participant.name}</span>
                        <span className="block text-xs text-gray-400">Kelas {participant.cls}{participant.isInternal ? " • Insidentil" : ""}</span>
                      </span>
                      {isSaving ? <Loader2 className="h-4 w-4 animate-spin text-[var(--color-primary)]" />
                        : isDone ? <Check className="h-5 w-5 text-green-600" />
                        : isConfirmed ? <Check className="h-5 w-5 text-[var(--color-primary)]" /> : null}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {confirmMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm overflow-hidden rounded-2xl bg-white text-center shadow-xl">
            <div className="bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-primary-hover)] px-6 py-8">
              <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-white/20 text-2xl font-bold text-white ring-2 ring-white/30">
                {confirmMember.name[0]}
              </span>
              <h2 className="mt-3 text-lg font-extrabold text-white">{confirmMember.name}</h2>
              <p className="mt-0.5 text-sm text-white/70">Kelas {confirmMember.cls}</p>
            </div>
            <div className="px-6 py-5">
              {confirmedIds.has(confirmMember.id) ? (
                <p className="text-sm font-medium text-gray-600">Nama ini sudah absen hadir.</p>
              ) : (
                <p className="text-sm font-medium text-gray-600">Apakah ini benar namamu?</p>
              )}
              <div className="mt-5 flex gap-2">
                <button onClick={() => setConfirmMember(null)}
                  className="flex-1 rounded-xl border border-gray-200 bg-white py-2.5 text-sm font-semibold text-gray-600 hover:bg-gray-50">
                  Tidak
                </button>
                {!confirmedIds.has(confirmMember.id) && (
                  <button onClick={confirmHadir}
                    className="flex-1 rounded-xl bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-primary-hover)] py-2.5 text-sm font-bold text-white shadow-lg shadow-[var(--color-primary)]/25 hover:opacity-95">
                    Ya
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {thanksOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm overflow-hidden rounded-2xl bg-white text-center shadow-xl">
            <div className="relative bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-primary-hover)] px-6 pt-8 pb-16">
              <div className="pointer-events-none absolute inset-0 overflow-hidden">
                <div className="absolute -top-10 -right-10 h-32 w-32 rounded-full bg-white/10 blur-2xl" />
                <div className="absolute -bottom-8 -left-8 h-24 w-24 rounded-full bg-white/10 blur-xl" />
              </div>
              <PartyPopper className="mx-auto h-10 w-10 text-white" />
              <h2 className="mt-3 text-lg font-extrabold text-white">Terima kasih!</h2>
            </div>
            <div className="-mt-10 px-6 pb-6">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-green-100 ring-8 ring-white">
                <Check className="h-8 w-8 text-green-600" />
              </div>
              <p className="mt-4 text-sm font-medium text-gray-700">Data kamu sudah tercatat hadir.</p>
              <p className="mt-1 text-xs text-gray-400">Selamat bermain, sampai jumpa di lapangan!</p>
              <button onClick={() => setThanksOpen(false)}
                className="mt-5 w-full rounded-xl bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-primary-hover)] py-3 text-sm font-bold text-white shadow-lg shadow-[var(--color-primary)]/25 transition-all hover:opacity-95 active:scale-[0.98]">
                OK
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
