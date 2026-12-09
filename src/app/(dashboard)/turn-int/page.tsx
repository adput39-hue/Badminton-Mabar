"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api-store";
import type { ApiInternalDetail, ApiInternalTournament } from "@/lib/api-types";
import { LoadingSpinner } from "@/components/loading-spinner";
import { useToast } from "@/components/toast";
import { todayDateOnly } from "@/lib/utils";
import { Trophy, Users, Swords, BarChart3, Crown, BookOpen, Plus, ListOrdered } from "lucide-react";
import { SetupTab } from "@/components/turn-int/setup-tab";
import { PlayersTab } from "@/components/turn-int/players-tab";
import { MatchesTab } from "@/components/turn-int/matches-tab";
import { ListTab } from "@/components/turn-int/list-tab";
import { StandingsTab } from "@/components/turn-int/standings-tab";
import { MvpTab } from "@/components/turn-int/mvp-tab";
import { RulesTab } from "@/components/turn-int/rules-tab";
import { LoadingOverlay } from "@/components/turn-int/loading-overlay";

type Tab = "setup" | "players" | "matches" | "list" | "standings" | "mvp" | "rules";

const TABS: { key: Tab; label: string; icon: typeof Trophy }[] = [
  { key: "setup", label: "Setup & Tim", icon: Trophy },
  { key: "players", label: "Master Pemain", icon: Users },
  { key: "matches", label: "Pertandingan", icon: Swords },
  { key: "list", label: "List Pertandingan", icon: ListOrdered },
  { key: "standings", label: "Klasemen", icon: BarChart3 },
  { key: "mvp", label: "MVP", icon: Crown },
  { key: "rules", label: "Aturan", icon: BookOpen },
];

export default function TurnIntPage() {
  const { toast } = useToast();
  const [events, setEvents] = useState<ApiInternalTournament[]>([]);
  const [eventId, setEventId] = useState("");
  const [detail, setDetail] = useState<ApiInternalDetail | null>(null);
  const [tab, setTab] = useState<Tab>("setup");
  const [allowedTabs, setAllowedTabs] = useState<Tab[]>(TABS.map((t) => t.key));
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const loadEvents = useCallback(async (preferredId?: string) => {
    try {
      const list = await apiFetch<ApiInternalTournament[]>("/api/internal");
      setEvents(list);
      const nextId = preferredId && list.some((e) => e.id === preferredId)
        ? preferredId
        : list[0]?.id || "";
      setEventId(nextId);
      return nextId;
    } catch (e) {
      toast("error", "Gagal memuat turnamen: " + (e as Error).message);
      return "";
    } finally {
      setLoading(false);
    }
  }, [toast]);

  const reload = useCallback(async () => {
    if (!eventId) { setDetail(null); return; }
    setRefreshing(true);
    try {
      const data = await apiFetch<ApiInternalDetail>(`/api/internal/${eventId}`);
      setDetail(data);
    } catch (e) {
      toast("error", "Gagal memuat detail: " + (e as Error).message);
    } finally {
      setRefreshing(false);
    }
  }, [eventId, toast]);

  // Izin per tab dari level user: sub-key turn-int-<tab> di menus.
  // Superadmin semua tab; level lama (hanya turn-int, tanpa sub-key) semua tab;
  // bila ada sub-key, hanya tab tersebut yang boleh dibuka.
  useEffect(() => {
    let allowed: Tab[] = TABS.map((t) => t.key);
    try {
      const raw = localStorage.getItem("user");
      const u = raw ? JSON.parse(raw) : null;
      if (u?.role !== "superadmin") {
        const menus: string[] | null = Array.isArray(u?.level?.menus) ? u.level.menus : null;
        if (menus) {
          const subs = TABS.map((t) => t.key).filter((k) => menus.includes(`turn-int-${k}`));
          if (subs.length) allowed = subs;
          else if (!menus.includes("turn-int")) allowed = [];
        }
      }
    } catch {}
    setAllowedTabs(allowed);

    const tabParam = new URLSearchParams(window.location.search).get("tab") as Tab | null;
    if (tabParam && allowed.includes(tabParam)) setTab(tabParam);
    else if (!allowed.includes("setup")) {
      const first = allowed[0];
      if (first) setTab(first);
    }
  }, []);

  useEffect(() => { void loadEvents(); }, [loadEvents]);
  useEffect(() => { void reload(); }, [reload]);

  async function createEvent() {
    setCreating(true);
    try {
      const name = window.prompt("Nama turnamen internal", `Turnamen Internal ${new Date().getFullYear()}`);
      if (!name) return;
      const created = await apiFetch<ApiInternalTournament>("/api/internal", {
        method: "POST",
        body: JSON.stringify({ name, eventDate: todayDateOnly(), teamCount: 4, targetScore: 30, courtCount: 4, roundCount: 9 }),
      });
      toast("success", "Turnamen dibuat dengan 4 tim (A–D)");
      await loadEvents(created.id);
      setTab("setup");
    } catch (e) {
      toast("error", "Gagal membuat turnamen: " + (e as Error).message);
    } finally {
      setCreating(false);
    }
  }

  if (loading) return <div className="flex justify-center py-20"><LoadingSpinner /></div>;

  if (allowedTabs.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-10 text-center">
        <p className="font-medium text-gray-600">Tidak ada akses ke Turn Int untuk akun ini.</p>
        <p className="mt-1 text-sm text-gray-400">Hubungi admin untuk diberikan hak akses — termasuk per tab — di Level Manager.</p>
        <Link href="/dashboard" className="mt-4 inline-block rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-semibold text-white">
          Ke Dashboard
        </Link>
      </div>
    );
  }

  const visibleTabs = TABS.filter((t) => allowedTabs.includes(t.key));
  const current = events.find((e) => e.id === eventId);

  return (
    <div className="space-y-5">
      <LoadingOverlay show={creating} text="Membuat turnamen..." />
      <LoadingOverlay show={refreshing && !creating} text="Memuat data..." />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--color-primary)]">Turn Int</h1>
          <p className="text-sm text-gray-500">Turnamen internal: ganda mix, class D/E/F/G, poin rally & MVP.</p>
        </div>
        <div className="flex items-center gap-2">
          <select
            className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
            value={eventId}
            onChange={(e) => setEventId(e.target.value)}
          >
            {events.length === 0 && <option value="">Belum ada turnamen</option>}
            {events.map((event) => <option key={event.id} value={event.id}>{event.name}</option>)}
          </select>
          {allowedTabs.includes("setup") && (
          <button
            onClick={createEvent}
            disabled={creating}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-3 py-2 text-sm font-semibold text-white hover:bg-[var(--color-primary-hover)] disabled:opacity-50"
          >
            <Plus className="h-4 w-4" /> Turnamen Baru
          </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-gray-200 pb-2">
        {visibleTabs.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
              tab === key ? "bg-[var(--color-primary)] text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
            }`}
          >
            <Icon className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>

      {!current || !detail ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-10 text-center">
          <Trophy className="mx-auto mb-3 h-10 w-10 text-gray-300" />
          <p className="font-medium text-gray-600">Belum ada turnamen internal.</p>
          <p className="mt-1 text-sm text-gray-400">Klik “Turnamen Baru” untuk membuat event beserta tim A–D.</p>
        </div>
      ) : tab === "setup" ? (
        <SetupTab detail={detail} reload={reload} patchDetail={(fn) => setDetail((prev) => (prev ? fn(prev) : prev))} onDeleted={() => loadEvents()} />
      ) : tab === "players" ? (
        <PlayersTab detail={detail} reload={reload} patchDetail={(fn) => setDetail((prev) => (prev ? fn(prev) : prev))} />
      ) : tab === "matches" ? (
        <MatchesTab detail={detail} reload={reload} patchDetail={(fn) => setDetail((prev) => (prev ? fn(prev) : prev))} />
      ) : tab === "list" ? (
        <ListTab detail={detail} reload={reload} />
      ) : tab === "standings" ? (
        <StandingsTab detail={detail} reload={reload} />
      ) : tab === "mvp" ? (
        <MvpTab detail={detail} reload={reload} />
      ) : (
        <RulesTab tournament={detail.tournament} />
      )}
    </div>
  );
}
