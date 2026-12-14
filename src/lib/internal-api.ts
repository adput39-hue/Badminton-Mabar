import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * HandlerTurn Int. Dipanggil dari API catch-all agar tidak menambah route file baru.
 * Semua data memakai tabel internal_* (terpisah dari members/teams/tournaments).
 */

type Body = Record<string, unknown>;
type Ctx<T> = { params: Promise<T> };

const VALID_CLASSES = ["D", "E", "F", "G"] as const;

/** Kategori pasangan yang digenerate otomatis (dari catatan Excel F4:K8). */
const VALID_CATEGORIES = ["D-E", "D-F", "E-F", "G-G", "F-G"] as const;

function normalizeCategory(v: unknown): string | null {
  const s = String(v ?? "").trim().toUpperCase().replace(/\s+/g, "");
  if (!s) return null;
  if ((VALID_CATEGORIES as readonly string[]).includes(s)) return s;
  return /^[A-Z]-[A-Z]$/.test(s) ? s : null;
}

function categoryClasses(category: string | null): [string, string] | null {
  if (!category) return null;
  const parts = category.split("-");
  if (parts.length !== 2) return null;
  return [parts[0], parts[1]];
}

const DEFAULT_CLASS_QUOTAS: Record<string, number> = { D: 2, E: 2, F: 3, G: 3 };

/** Daftar class dinamis per turnamen, mis. { "C": 2, "D": 2, "E": 3, "F": 1 }. */
function parseClassQuotas(v: unknown): Record<string, number> {
  let obj: unknown = v;
  if (typeof v === "string") {
    try { obj = JSON.parse(v); } catch { obj = null; }
  }
  if (obj && typeof obj === "object" && !Array.isArray(obj)) {
    const out: Record<string, number> = {};
    for (const [k, val] of Object.entries(obj as Record<string, unknown>)) {
      const key = String(k).trim().toUpperCase();
      if (!/^[A-Z]$/.test(key)) continue;
      const n = Math.trunc(Number(val));
      out[key] = Number.isFinite(n) ? Math.max(0, n) : 0;
    }
    if (Object.keys(out).length) return out;
  }
  return { ...DEFAULT_CLASS_QUOTAS };
}

function parsePairCategories(v: unknown): string[] {
  const raw: string[] = Array.isArray(v) ? v.map(String) : String(v ?? "").split(",");
  const out: string[] = [];
  for (const item of raw) {
    const c = normalizeCategory(item);
    if (c && !out.includes(c)) out.push(c);
  }
  return out.length ? out : [...VALID_CATEGORIES];
}

function quotaInt(v: unknown, fallback: number): number {
  return Math.max(0, intValue(v, fallback));
}

function getPbId(request: Request, body?: Body): string {
  const query = new URL(request.url).searchParams.get("pbId");
  return query || request.headers.get("x-pb-id") || String(body?.pbId || "") || "default";
}

function str(v: unknown): string {
  return String(v ?? "").trim();
}

function intOrNull(v: unknown): number | null {
  if (v === "" || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

function localDateStr(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function normalizeEventDate(v: unknown): string {
  const s = str(v);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : localDateStr();
}

function intValue(v: unknown, fallback: number): number {
  const n = intOrNull(v);
  return n === null ? fallback : n;
}

function normalizeClass(v: unknown): string {
  const s = str(v).toUpperCase();
  return /^[A-Z]$/.test(s) ? s : "D";
}

function normalizeGender(v: unknown): string {
  const s = str(v).toLowerCase();
  if (!s) return "L";
  if (["l", "1", "cowok", "laki", "laki-laki", "male", "pria"].includes(s)) return "L";
  if (["p", "2", "cewek", "perempuan", "wanita", "female"].includes(s)) return "P";
  return "L";
}

function err(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

async function ownedTournament(request: Request, id: string, body?: Body) {
  const pbId = getPbId(request, body);
  const tournament = await prisma.internalTournament.findFirst({ where: { id, pbId } });
  if (!tournament) return null;
  return tournament;
}

/* ------------------------------------------------------------------ */
/* Evaluasi skor: target bisa di-setting (30 / 42 / dst), tanpa deuce   */
/* ------------------------------------------------------------------ */
function evaluateMatch(
  input: {
    team1Id: string | null;
    team2Id: string | null;
    p1aId: string | null;
    p1bId: string | null;
    p2aId: string | null;
    p2bId: string | null;
    score1: number | null;
    score2: number | null;
  },
  targetScore: number
): { status: string; winnerTeam: number | null } {
  const ids = [input.p1aId, input.p1bId, input.p2aId, input.p2bId].filter(Boolean) as string[];
  if (
    !input.team1Id || !input.team2Id ||
    ids.length < 4 || input.score1 === null || input.score2 === null
  ) {
    return { status: "BELUM LENGKAP", winnerTeam: null };
  }
  if (input.team1Id === input.team2Id) return { status: "TIM SAMA", winnerTeam: null };
  if (new Set(ids).size !== 4) return { status: "PEMAIN DOBEL", winnerTeam: null };

  const { score1, score2 } = input;
  const valid =
    score1 >= 0 && score2 >= 0 &&
    score1 <= targetScore && score2 <= targetScore &&
    Math.max(score1, score2) === targetScore &&
    Math.min(score1, score2) < targetScore;
  if (!valid) return { status: "CEK SKOR", winnerTeam: null };

  return { status: "SELESAI", winnerTeam: score1 > score2 ? 1 : 2 };
}

async function resolvePlayers(
  tournamentId: string,
  side1Id: string | null,
  side2Id: string | null,
  ids: (string | null)[],
  categories: (string | null)[] = [null, null]
): Promise<{ ok: boolean; message?: string }> {
  if (!side1Id || !side2Id) return { ok: true };
  const players = await prisma.internalPlayer.findMany({
    where: { tournamentId, id: { in: ids.filter(Boolean) as string[] } },
    select: { id: true, teamId: true, gender: true, class: true },
  });
  const map = new Map(players.map((p) => [p.id, p]));
  for (const id of ids.filter(Boolean) as string[]) {
    if (!map.has(id)) return { ok: false, message: `Pemain ${id} tidak ditemukan di turnamen ini` };
  }
  const pairs = [
    { teamId: side1Id, ids: ids.slice(0, 2), expected: categoryClasses(categories[0]) },
    { teamId: side2Id, ids: ids.slice(2, 4), expected: categoryClasses(categories[1]) },
  ];
  for (const pair of pairs) {
    const found = pair.ids.map((id) => map.get(id!)).filter(Boolean);
    if (found.some((p) => p!.teamId !== pair.teamId)) {
      return { ok: false, message: "Pemain harus berasal dari tim yang dipilih pada sisi tersebut" };
    }
    if (pair.expected) {
      // Berbasis class: slot pertama harus class pertama, slot kedua class kedua.
      // Gender tidak dicek karena jumlah cowok/cewek peserta belum tentu seimbang.
      const [aId, bId] = pair.ids;
      const a = aId ? map.get(aId) : undefined;
      const b = bId ? map.get(bId) : undefined;
      if (a && a.class !== pair.expected[0]) {
        return { ok: false, message: `Pemain pertama harus class ${pair.expected[0]} (kategori ${pair.expected.join("-")})` };
      }
      if (b && b.class !== pair.expected[1]) {
        return { ok: false, message: `Pemain kedua harus class ${pair.expected[1]} (kategori ${pair.expected.join("-")})` };
      }
    } else {
      const genders = found.map((p) => p!.gender).sort().join("");
      if (found.length === 2 && genders !== "LP") {
        return { ok: false, message: "Tanpa kategori, setiap pasangan harus 1 cowok + 1 cewek" };
      }
    }
  }
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Event                                                               */
/* ------------------------------------------------------------------ */
export async function internalList(request: Request) {
  const pbId = getPbId(request);
  const tournaments = await prisma.internalTournament.findMany({
    // Penampungan pemain manual (status "pool") adalah urusan belakang layar,
    // tidak ditampilkan di daftar Turn Int.
    where: pbId ? { pbId, status: { not: "pool" } } : { status: { not: "pool" } },
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { teams: true, players: true, matches: true } } },
  });
  return NextResponse.json(tournaments);
}

export async function internalCreate(request: Request) {
  try {
    const body = (await request.json()) as Body;
    const pbId = getPbId(request, body);
    const name = str(body.name);
    if (!name) return err("Nama turnamen wajib diisi");
    const pb = await prisma.pb.findUnique({ where: { id: pbId } });
    if (!pb) return err(`PB "${pbId}" tidak ditemukan. Pastikan user sudah login dengan PB yang valid.`);

    const teamCount = Math.min(26, Math.max(1, intValue(body.teamCount, 4)));
    const teamNames = Array.isArray(body.teams) ? body.teams : [];
    const tournament = await prisma.internalTournament.create({
      data: {
        pbId,
        name,
        eventDate: normalizeEventDate(body.eventDate),
        classQuotas: JSON.stringify(parseClassQuotas(body.classQuotas)),
        pairCategories: parsePairCategories(body.pairCategories).join(","),
        quotaMale: quotaInt(body.quotaMale, 5),
        quotaFemale: quotaInt(body.quotaFemale, 5),
        targetScore: Math.max(1, intValue(body.targetScore, 30)),
        courtCount: Math.max(1, intValue(body.courtCount, 4)),
        roundCount: Math.max(1, intValue(body.roundCount, 9)),
        winPoints: intValue(body.winPoints, 3),
        lossPoints: intValue(body.lossPoints, 0),
        teams: {
          create: Array.from({ length: teamCount }, (_, i) => ({
            name: str(teamNames[i]) || `Team ${String.fromCharCode(65 + i)}`,
          })),
        },
      },
    });
    return NextResponse.json(tournament, { status: 201 });
  } catch (error) {
    console.error("POST /api/internal error:", error);
    return err(String(error), 500);
  }
}

export async function internalDetail(request: Request, { params }: Ctx<{ id: string }>) {
  const { id } = await params;
  const tournament = await ownedTournament(request, id);
  if (!tournament) return err("Turnamen tidak ditemukan", 404);
  const [teams, players, matches] = await Promise.all([
    prisma.internalTeam.findMany({ where: { tournamentId: id }, orderBy: { createdAt: "asc" } }),
    prisma.internalPlayer.findMany({ where: { tournamentId: id }, orderBy: { createdAt: "asc" } }),
    prisma.internalMatch.findMany({ where: { tournamentId: id }, orderBy: [{ round: "asc" }, { court: "asc" }, { createdAt: "asc" }] }),
  ]);
  return NextResponse.json({ tournament, teams, players, matches });
}

export async function internalUpdate(request: Request, { params }: Ctx<{ id: string }>) {
  try {
    const { id } = await params;
    const body = (await request.json()) as Body;
    if (!(await ownedTournament(request, id, body))) return err("Turnamen tidak ditemukan", 404);
    const data: Prisma.InternalTournamentUpdateInput = {};
    if (body.name !== undefined) data.name = str(body.name);
    if (body.eventDate !== undefined) data.eventDate = normalizeEventDate(body.eventDate);
    if (body.classQuotas !== undefined) data.classQuotas = JSON.stringify(parseClassQuotas(body.classQuotas));
    if (body.pairCategories !== undefined) data.pairCategories = parsePairCategories(body.pairCategories).join(",");
    if (body.quotaMale !== undefined) data.quotaMale = quotaInt(body.quotaMale, 5);
    if (body.quotaFemale !== undefined) data.quotaFemale = quotaInt(body.quotaFemale, 5);
    if (body.targetScore !== undefined) data.targetScore = Math.max(1, intValue(body.targetScore, 30));
    if (body.courtCount !== undefined) data.courtCount = Math.max(1, intValue(body.courtCount, 4));
    if (body.roundCount !== undefined) data.roundCount = Math.max(1, intValue(body.roundCount, 9));
    if (body.winPoints !== undefined) data.winPoints = intValue(body.winPoints, 3);
    if (body.lossPoints !== undefined) data.lossPoints = intValue(body.lossPoints, 0);
    if (body.status !== undefined) data.status = str(body.status) || "active";
    const tournament = await prisma.internalTournament.update({ where: { id }, data });
    return NextResponse.json(tournament);
  } catch (error) {
    return err(String(error), 500);
  }
}

export async function internalDelete(request: Request, { params }: Ctx<{ id: string }>) {
  const { id } = await params;
  if (!(await ownedTournament(request, id))) return err("Turnamen tidak ditemukan", 404);
  await prisma.internalTournament.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}

/* ------------------------------------------------------------------ */
/* Tim                                                                 */
/* ------------------------------------------------------------------ */
export async function internalTeamCreate(request: Request, { params }: Ctx<{ id: string }>) {
  try {
    const { id } = await params;
    const body = (await request.json()) as Body;
    if (!(await ownedTournament(request, id, body))) return err("Turnamen tidak ditemukan", 404);
    const name = str(body.name);
    if (!name) return err("Nama tim wajib diisi");
    const team = await prisma.internalTeam.create({
      data: { tournamentId: id, name, color: str(body.color) || "#0d9488" },
    });
    return NextResponse.json(team, { status: 201 });
  } catch (error) {
    return err(String(error), 500);
  }
}

export async function internalTeamUpdate(request: Request, { params }: Ctx<{ id: string; teamId: string }>) {
  try {
    const { id, teamId } = await params;
    const body = (await request.json()) as Body;
    if (!(await ownedTournament(request, id, body))) return err("Turnamen tidak ditemukan", 404);
    const found = await prisma.internalTeam.findFirst({ where: { id: teamId, tournamentId: id } });
    if (!found) return err("Tim tidak ditemukan", 404);
    const team = await prisma.internalTeam.update({
      where: { id: teamId },
      data: { name: str(body.name) || undefined, color: str(body.color) || undefined },
    });
    return NextResponse.json(team);
  } catch (error) {
    return err(String(error), 500);
  }
}

export async function internalTeamDelete(request: Request, { params }: Ctx<{ id: string; teamId: string }>) {
  try {
    const { id, teamId } = await params;
    if (!(await ownedTournament(request, id))) return err("Turnamen tidak ditemukan", 404);
    const used = await prisma.internalMatch.count({
      where: { tournamentId: id, OR: [{ team1Id: teamId }, { team2Id: teamId }] },
    });
    if (used) return err("Tim sudah dipakai di pertandingan dan tidak bisa dihapus", 409);
    const playerCount = await prisma.internalPlayer.count({ where: { tournamentId: id, teamId } });
    if (playerCount) return err(`Tim masih memiliki ${playerCount} pemain. Pindahkan atau hapus pemain terlebih dahulu`, 409);
    await prisma.internalTeam.delete({ where: { id: teamId } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return err(String(error), 500);
  }
}

/* ------------------------------------------------------------------ */
/* Master pemain Turn Int                                              */
/* ------------------------------------------------------------------ */
export async function internalPlayerCreate(request: Request, { params }: Ctx<{ id: string }>) {
  try {
    const { id } = await params;
    const body = (await request.json()) as Body;
    const name = str(body.name);
    const teamId = str(body.teamId);
    if (!name) return err("Nama wajib diisi");
    const [tournament, team, dup] = await Promise.all([
      ownedTournament(request, id, body),
      teamId ? prisma.internalTeam.findFirst({ where: { id: teamId, tournamentId: id } }) : Promise.resolve(null),
      prisma.internalPlayer.findFirst({ where: { tournamentId: id, name: { equals: name, mode: "insensitive" } } }),
    ]);
    if (!tournament) return err("Turnamen tidak ditemukan", 404);
    if (dup) return err(`Nama pemain "${name}" sudah ada di turnamen ini`, 409);
    if (teamId && !team) return err("Tim tidak ditemukan di turnamen ini");

    const player = await prisma.internalPlayer.create({
      data: {
        tournamentId: id,
        teamId: teamId || null,
        name,
        class: normalizeClass(body.class),
        gender: normalizeGender(body.gender),
        note: str(body.note) || null,
      },
    });
    return NextResponse.json(player, { status: 201 });
  } catch (error) {
    return err(String(error), 500);
  }
}

/**
 * Semua pemain Turn Int dalam satu PB (lintas turnamen).
 * Dipakai picker peserta Jadwal (tab Manual / Turn Int).
 */
export async function internalPlayersAll(request: Request) {
  try {
    const pbId = getPbId(request);
    const players = await prisma.internalPlayer.findMany({
      where: pbId ? { tournament: { pbId } } : undefined,
      orderBy: { name: "asc" },
      include: { tournament: { select: { name: true, eventDate: true } } },
    });
    return NextResponse.json(
      players.map((p) => ({
        id: p.id,
        tournamentId: p.tournamentId,
        teamId: p.teamId,
        name: p.name,
        class: p.class,
        gender: p.gender,
        note: p.note,
        createdAt: p.createdAt,
        tournamentName: p.tournament.name,
        tournamentEventDate: p.tournament.eventDate,
      }))
    );
  } catch (error) {
    return err(String(error), 500);
  }
}

/**
 * Buat pemain manual dari picker Jadwal.
 * Aturan: nama yang sudah ada di PB mana pun dipakai ulang (idempotent);
 * pemain baru dititipkan ke turnamen terdekat (upcoming terdekat, kalau tidak
 * ada yang terbaru) di PB yang sama dengan tim kosong.
 */
export async function internalPlayerCreateForPb(request: Request) {
  try {
    const body = (await request.json()) as Body;
    const pbId = getPbId(request, body);
    const name = str(body.name);
    if (!name) return err("Nama wajib diisi");

    const existing = await prisma.internalPlayer.findFirst({
      where: { tournament: { pbId }, name: { equals: name, mode: "insensitive" } },
      include: { tournament: { select: { name: true, eventDate: true } } },
    });
    if (existing) {
      return NextResponse.json(
        {
          id: existing.id,
          tournamentId: existing.tournamentId,
          teamId: existing.teamId,
          name: existing.name,
          class: existing.class,
          gender: existing.gender,
          note: existing.note,
          createdAt: existing.createdAt,
          tournamentName: existing.tournament.name,
          tournamentEventDate: existing.tournament.eventDate,
          reused: true,
        },
        { status: 200 }
      );
    }

    let tournaments = await prisma.internalTournament.findMany({ where: { pbId } });
    if (!tournaments.length) {
      // Belakang layar: buat penampungan pemain manual otomatis agar
      // tambah peserta tidak pernah gagal hanya karena belum ada turnamen.
      // Status "pool" membuatnya tidak tampil di daftar Turn Int.
      const pool = await prisma.internalTournament.create({
        data: { pbId, name: "Pemain Manual", eventDate: localDateStr(), status: "pool" },
      });
      tournaments = [pool];
    }
    // Turnamen asli selalu didahulukan; penampungan hanya dipakai bila belum ada turnamen asli.
    const realTournaments = tournaments.filter((t) => t.status !== "pool");
    const candidates = realTournaments.length ? realTournaments : tournaments;
    const today = localDateStr();
    const upcoming = candidates
      .filter((t) => t.eventDate >= today)
      .sort((a, b) => a.eventDate.localeCompare(b.eventDate) || b.createdAt.getTime() - a.createdAt.getTime());
    const past = candidates
      .filter((t) => t.eventDate < today)
      .sort((a, b) => b.eventDate.localeCompare(a.eventDate) || b.createdAt.getTime() - a.createdAt.getTime());
    const home = upcoming[0] || past[0] || candidates[0];

    const player = await prisma.internalPlayer.create({
      data: {
        tournamentId: home.id,
        teamId: null,
        name,
        class: normalizeClass(body.class),
        gender: normalizeGender(body.gender),
        note: str(body.note) || null,
      },
      include: { tournament: { select: { name: true, eventDate: true } } },
    });
    return NextResponse.json(
      {
        id: player.id,
        tournamentId: player.tournamentId,
        teamId: player.teamId,
        name: player.name,
        class: player.class,
        gender: player.gender,
        note: player.note,
        createdAt: player.createdAt,
        tournamentName: player.tournament.name,
        tournamentEventDate: player.tournament.eventDate,
        reused: false,
      },
      { status: 201 }
    );
  } catch (error) {
    return err(String(error), 500);
  }
}

export async function internalPlayerUpdate(request: Request, { params }: Ctx<{ id: string; playerId: string }>) {
  try {
    const { id, playerId } = await params;
    const body = (await request.json()) as Body;
    const [tournament, team, found, dup] = await Promise.all([
      ownedTournament(request, id, body),
      body.teamId !== undefined && str(body.teamId)
        ? prisma.internalTeam.findFirst({ where: { id: str(body.teamId), tournamentId: id } })
        : Promise.resolve(null),
      prisma.internalPlayer.findFirst({ where: { id: playerId, tournamentId: id } }),
      body.name !== undefined && str(body.name)
        ? prisma.internalPlayer.findFirst({
            where: { tournamentId: id, id: { not: playerId }, name: { equals: str(body.name), mode: "insensitive" } },
          })
        : Promise.resolve(null),
    ]);
    if (!tournament) return err("Turnamen tidak ditemukan", 404);
    if (dup) return err(`Nama pemain "${str(body.name)}" sudah ada di turnamen ini`, 409);
    const data: Prisma.InternalPlayerUpdateInput = {};
    if (body.name !== undefined) data.name = str(body.name);
    if (body.teamId !== undefined) {
      if (!str(body.teamId)) {
        data.team = { disconnect: true };
      } else {
        if (!team) return err("Tim tidak ditemukan di turnamen ini");
        data.team = { connect: { id: team.id } };
      }
    }
    if (body.class !== undefined) data.class = normalizeClass(body.class);
    if (body.gender !== undefined) data.gender = normalizeGender(body.gender);
    if (body.note !== undefined) data.note = str(body.note) || null;
    if (!found) return err("Pemain tidak ditemukan", 404);
    const player = await prisma.internalPlayer.update({ where: { id: playerId }, data });
    // Bila class/tim berubah, match SELESAI yang memakai pemain ini bisa tidak valid lagi.
    if (body.class !== undefined || body.teamId !== undefined) {
      const affected = await prisma.internalMatch.findMany({
        where: {
          tournamentId: id,
          status: "SELESAI",
          OR: [{ p1aId: playerId }, { p1bId: playerId }, { p2aId: playerId }, { p2bId: playerId }],
        },
      });
      for (const m of affected) {
        const check = await resolvePlayers(id, m.team1Id, m.team2Id, [m.p1aId, m.p1bId, m.p2aId, m.p2bId], [m.category1, m.category2]);
        if (!check.ok) {
          await prisma.internalMatch.update({ where: { id: m.id }, data: { status: "CEK SKOR", winnerTeam: null } });
        }
      }
    }
    return NextResponse.json(player);
  } catch (error) {
    return err(String(error), 500);
  }
}

export async function internalPlayerDelete(request: Request, { params }: Ctx<{ id: string; playerId: string }>) {
  try {
    const { id, playerId } = await params;
    if (!(await ownedTournament(request, id))) return err("Turnamen tidak ditemukan", 404);
    const finishedUsed = await prisma.internalMatch.count({
      where: {
        tournamentId: id,
        status: "SELESAI",
        OR: [{ p1aId: playerId }, { p1bId: playerId }, { p2aId: playerId }, { p2bId: playerId }],
      },
    });
    if (finishedUsed) {
      return err("Pemain dipakai di pertandingan yang sudah SELESAI dan tidak bisa dihapus. Ubah dulu pemainnya di Pertandingan, atau hapus pertandingannya.", 409);
    }
    const found = await prisma.internalPlayer.findFirst({ where: { id: playerId, tournamentId: id } });
    if (!found) return err("Pemain tidak ditemukan", 404);
    await prisma.internalPlayer.delete({ where: { id: playerId } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return err(String(error), 500);
  }
}

export async function internalPlayersImport(request: Request, { params }: Ctx<{ id: string }>) {
  try {
    const { id } = await params;
    const body = (await request.json()) as Body;
    if (!(await ownedTournament(request, id, body))) return err("Turnamen tidak ditemukan", 404);
    const raw = Array.isArray(body.players) ? body.players : [];
    if (!raw.length) return err("Tidak ada data untuk diimpor");

    // Import selalu menghasilkan pemain "Belum diatur". Tim dibagi oleh sistem
    // lewat endpoint auto-assign, bukan diambil dari kolom Excel.
    const existing = await prisma.internalPlayer.findMany({ where: { tournamentId: id }, select: { name: true } });
    const seen = new Set(existing.map((p) => p.name.trim().toLowerCase()));
    const errors: string[] = [];
    const toCreate: Prisma.InternalPlayerCreateManyInput[] = [];

    raw.forEach((row, i) => {
      const r = (row || {}) as Body;
      const name = str(r.name);
      if (!name) {
        errors.push(`Baris ${i + 2}: nama kosong, dilewati`);
        return;
      }
      const key = name.toLowerCase();
      if (seen.has(key)) {
        errors.push(`Baris ${i + 2}: "${name}" sudah ada, dilewati`);
        return;
      }
      seen.add(key);
      toCreate.push({
        tournamentId: id,
        teamId: null,
        name,
        class: normalizeClass(r.class),
        gender: normalizeGender(r.gender),
        note: str(r.note) || null,
      });
    });

    if (toCreate.length) await prisma.internalPlayer.createMany({ data: toCreate });
    return NextResponse.json({ imported: toCreate.length, skipped: raw.length - toCreate.length, errors });
  } catch (error) {
    console.error("POST /api/internal/[id]/players/import error:", error);
    return err(String(error), 500);
  }
}

/**
 * Reset turnamen: hapus semua pertandingan dan semua pemain sekaligus.
 * Tim dan pengaturan (class quota, kategori, target skor, dll.) tetap dipertahankan
 * supaya setelah import pemain tinggal mengatur tim & generate jadwal.
 */
export async function internalReset(request: Request, { params }: Ctx<{ id: string }>) {
  try {
    const { id } = await params;
    const body = (await request.json().catch(() => ({}))) as Body;
    if (!(await ownedTournament(request, id, body))) return err("Turnamen tidak ditemukan", 404);
    if (body.confirm !== true) return err("Konfirmasi diperlukan untuk reset turnamen", 400);

    const [matchCount, playerCount] = await Promise.all([
      prisma.internalMatch.count({ where: { tournamentId: id } }),
      prisma.internalPlayer.count({ where: { tournamentId: id } }),
    ]);
    if (body.dryRun === true) {
      return NextResponse.json({ matches: matchCount, players: playerCount, dryRun: true });
    }
    await prisma.$transaction([
      prisma.internalMatch.deleteMany({ where: { tournamentId: id } }),
      prisma.internalPlayer.deleteMany({ where: { tournamentId: id } }),
    ]);
    return NextResponse.json({ deletedMatches: matchCount, deletedPlayers: playerCount });
  } catch (error) {
    return err(String(error), 500);
  }
}

/**
 * Hapus semua pemain dalam satu turnamen (untuk bisa import ulang data).
 * Pemain yang dipakai di pertandingan SELESAI dipertahankan agar hasil tidak invalid.
 * Slot pertandingan lain yang mengacu ke pemain dihapus akan dikosongkan dan
 * statusnya dihitung ulang.
 */
export async function internalPlayersDeleteAll(request: Request, { params }: Ctx<{ id: string }>) {
  try {
    const { id } = await params;
    const body = (await request.json().catch(() => ({}))) as Body;
    if (!(await ownedTournament(request, id, body))) return err("Turnamen tidak ditemukan", 404);
    if (body.confirm !== true) return err("Konfirmasi diperlukan untuk menghapus semua pemain", 400);

    const [players, finished] = await Promise.all([
      prisma.internalPlayer.findMany({ where: { tournamentId: id }, select: { id: true } }),
      prisma.internalMatch.findMany({
        where: { tournamentId: id, status: "SELESAI" },
        select: { p1aId: true, p1bId: true, p2aId: true, p2bId: true },
      }),
    ]);
    const locked = new Set<string>();
    finished.forEach((m) => [m.p1aId, m.p1bId, m.p2aId, m.p2bId].forEach((pid) => { if (pid) locked.add(pid); }));
    const ids = players.map((p) => p.id).filter((pid) => !locked.has(pid));
    if (body.dryRun === true) {
      return NextResponse.json({ total: players.length, matched: ids.length, kept: locked.size, deleted: 0, dryRun: true });
    }

    const affected = await prisma.internalMatch.findMany({
      where: {
        tournamentId: id,
        OR: [{ p1aId: { in: ids } }, { p1bId: { in: ids } }, { p2aId: { in: ids } }, { p2bId: { in: ids } }],
      },
    });
    const deleted = await prisma.internalPlayer.deleteMany({ where: { id: { in: ids }, tournamentId: id } });
    const tournament = await prisma.internalTournament.findUnique({ where: { id }, select: { targetScore: true } });
    const writes = (tournament ? affected : []).map((m) => {
      const result = evaluateMatch(m, tournament!.targetScore);
      return prisma.internalMatch.update({
        where: { id: m.id },
        data: { status: result.status, winnerTeam: result.winnerTeam },
      });
    });
    if (writes.length) await prisma.$transaction(writes);

    return NextResponse.json({ total: players.length, deleted: deleted.count, kept: locked.size, matchesUpdated: writes.length });
  } catch (error) {
    return err(String(error), 500);
  }
}

/**
 * Bagikan pemain yang belum punya tim ke tim-tim secara otomatis.
 * Prioritas: tim yang masih butuh class pemain ini, lalu yang masih butuh
 * gender pemain ini, lalu tim dengan pemain paling sedikit. Seri = acak.
 * Pemain yang sudah punya tim tidak diubah.
 */
export async function internalPlayersAutoAssign(request: Request, { params }: Ctx<{ id: string }>) {
  try {
    const { id } = await params;
    const body = (await request.json().catch(() => ({}))) as Body;
    const reset = body.reset === true;
    const tournament = await ownedTournament(request, id);
    if (!tournament) return err("Turnamen tidak ditemukan", 404);

    const [teams, players, finished] = await Promise.all([
      prisma.internalTeam.findMany({ where: { tournamentId: id }, orderBy: { createdAt: "asc" } }),
      prisma.internalPlayer.findMany({ where: { tournamentId: id }, orderBy: { createdAt: "asc" } }),
      reset
        ? prisma.internalMatch.findMany({
            where: { tournamentId: id, status: "SELESAI" },
            select: { p1aId: true, p1bId: true, p2aId: true, p2bId: true },
          })
        : Promise.resolve([]),
    ]);
    if (!teams.length) return err("Belum ada tim untuk membagikan pemain");

    // Mode reset: semua pemain dianggap belum punya tim, kecuali yang sudah
    // dipakai di pertandingan SELESAI — itu dipertahankan agar hasil tidak invalid.
    const lockedIds = new Set<string>();
    if (reset) {
      finished.forEach((m) => [m.p1aId, m.p1bId, m.p2aId, m.p2bId].forEach((pid) => { if (pid) lockedIds.add(pid); }));
    }
    const plan = reset ? players.map((p) => (lockedIds.has(p.id) ? p : { ...p, teamId: null })) : players;

    const quotas = parseClassQuotas(tournament.classQuotas);
    const counts = new Map<string, { total: number; byClass: Map<string, number>; byGender: Map<string, number> }>();
    for (const t of teams) counts.set(t.id, { total: 0, byClass: new Map(), byGender: new Map() });
    for (const p of plan) {
      if (!p.teamId) continue;
      const c = counts.get(p.teamId);
      if (!c) continue;
      c.total++;
      c.byClass.set(p.class, (c.byClass.get(p.class) || 0) + 1);
      c.byGender.set(p.gender, (c.byGender.get(p.gender) || 0) + 1);
    }

    const unassigned = shuffle(plan.filter((p) => !p.teamId));
    const originalTeam = new Map(players.map((p) => [p.id, p.teamId]));
    // Pemain yang pindah tim harus dikeluarkan dari slot pertandingan yang belum
    // selesai. Tanpa ini, slot lama tetap menampilkan nama tim lama padahal
    // pemainnya sudah pindah — pemain tampak bermain untuk dua tim.
    const movedIds = new Set<string>();
    // Hitung pembagian di memori dulu, lalu tulis sekaligus per tim.
    // Update satu per satu membuat transaksi melewati batas 5 detik saat
    // pemainnya banyak (live: 40 pemain) dan memicu error 500.
    const grouped = new Map<string, string[]>();
    for (const p of unassigned) {
      const needClass = (t: (typeof teams)[number]) => (quotas[p.class] ?? 0) - (counts.get(t.id)?.byClass.get(p.class) || 0);
      const needGender = (t: (typeof teams)[number]) =>
        (p.gender === "L" ? tournament.quotaMale : tournament.quotaFemale) - (counts.get(t.id)?.byGender.get(p.gender) || 0);
      const candidates = shuffle(teams);
      candidates.sort((a, b) =>
        needClass(b) - needClass(a) ||
        needGender(b) - needGender(a) ||
        (counts.get(a.id)?.total || 0) - (counts.get(b.id)?.total || 0)
      );
      const chosen = candidates[0];
      const ids = grouped.get(chosen.id) || [];
      ids.push(p.id);
      grouped.set(chosen.id, ids);
      const oldTeamId = originalTeam.get(p.id) || null;
      if (oldTeamId && oldTeamId !== chosen.id) movedIds.add(p.id);
      const c = counts.get(chosen.id)!;
      c.total++;
      c.byClass.set(p.class, (c.byClass.get(p.class) || 0) + 1);
      c.byGender.set(p.gender, (c.byGender.get(p.gender) || 0) + 1);
    }
    const writes = [...grouped.entries()].map(([teamId, ids]) =>
      prisma.internalPlayer.updateMany({ where: { id: { in: ids }, tournamentId: id }, data: { teamId } })
    );

    // Kosongkan slot pemain yang pindah tim di pertandingan yang belum SELESAI,
    // lalu hitung ulang status/winner supaya tetap konsisten.
    const matchWrites = [];
    if (movedIds.size) {
      const openMatches = await prisma.internalMatch.findMany({
        where: { tournamentId: id, status: { not: "SELESAI" } },
      });
      for (const m of openMatches) {
        const next = {
          p1aId: m.p1aId && movedIds.has(m.p1aId) ? null : m.p1aId,
          p1bId: m.p1bId && movedIds.has(m.p1bId) ? null : m.p1bId,
          p2aId: m.p2aId && movedIds.has(m.p2aId) ? null : m.p2aId,
          p2bId: m.p2bId && movedIds.has(m.p2bId) ? null : m.p2bId,
        };
        if (next.p1aId === m.p1aId && next.p1bId === m.p1bId && next.p2aId === m.p2aId && next.p2bId === m.p2bId) continue;
        const result = evaluateMatch(
          { team1Id: m.team1Id, team2Id: m.team2Id, ...next, score1: m.score1, score2: m.score2 },
          tournament.targetScore
        );
        matchWrites.push(
          prisma.internalMatch.update({
            where: { id: m.id },
            data: { ...next, status: result.status, winnerTeam: result.winnerTeam },
          })
        );
      }
    }
    if (writes.length || matchWrites.length) await prisma.$transaction([...writes, ...matchWrites]);

    return NextResponse.json({
      assigned: unassigned.length,
      totalUnassigned: unassigned.length,
      kept: reset ? lockedIds.size : 0,
      moved: movedIds.size,
      matchesCleared: matchWrites.length,
    });
  } catch (error) {
    return err(String(error), 500);
  }
}

/* ------------------------------------------------------------------ */
/* Pertandingan                                                        */
/* ------------------------------------------------------------------ */
async function matchInput(body: Body) {
  return {
    round: Math.max(1, intValue(body.round, 1)),
    court: Math.max(1, intValue(body.court, 1)),
    team1Id: str(body.team1Id) || null,
    team2Id: str(body.team2Id) || null,
    p1aId: str(body.p1aId) || null,
    p1bId: str(body.p1bId) || null,
    p2aId: str(body.p2aId) || null,
    p2bId: str(body.p2bId) || null,
    category1: normalizeCategory(body.category1),
    category2: normalizeCategory(body.category2),
    score1: intOrNull(body.score1),
    score2: intOrNull(body.score2),
    note: str(body.note) || null,
  };
}

export async function internalMatchCreate(request: Request, { params }: Ctx<{ id: string }>) {
  try {
    const { id } = await params;
    const body = (await request.json()) as Body;
    const tournament = await ownedTournament(request, id, body);
    if (!tournament) return err("Turnamen tidak ditemukan", 404);
    const input = await matchInput(body);
    const check = await resolvePlayers(id, input.team1Id, input.team2Id, [input.p1aId, input.p1bId, input.p2aId, input.p2bId], [input.category1, input.category2]);
    if (!check.ok) return err(check.message || "Data pemain tidak valid");

    const result = evaluateMatch(input, tournament.targetScore);
    const match = await prisma.internalMatch.create({
      data: { ...input, tournamentId: id, status: result.status, winnerTeam: result.winnerTeam },
    });
    return NextResponse.json(match, { status: 201 });
  } catch (error) {
    return err(String(error), 500);
  }
}

export async function internalMatchUpdate(request: Request, { params }: Ctx<{ id: string; matchId: string }>) {
  try {
    const { id, matchId } = await params;
    const body = (await request.json()) as Body;
    const tournament = await ownedTournament(request, id, body);
    if (!tournament) return err("Turnamen tidak ditemukan", 404);
    const input = await matchInput(body);
    const check = await resolvePlayers(id, input.team1Id, input.team2Id, [input.p1aId, input.p1bId, input.p2aId, input.p2bId], [input.category1, input.category2]);
    if (!check.ok) return err(check.message || "Data pemain tidak valid");

    const found = await prisma.internalMatch.findFirst({ where: { id: matchId, tournamentId: id } });
    if (!found) return err("Pertandingan tidak ditemukan", 404);
    const result = evaluateMatch(input, tournament.targetScore);
    const match = await prisma.internalMatch.update({
      where: { id: matchId },
      data: { ...input, status: result.status, winnerTeam: result.winnerTeam },
    });
    return NextResponse.json(match);
  } catch (error) {
    return err(String(error), 500);
  }
}

export async function internalMatchDelete(request: Request, { params }: Ctx<{ id: string; matchId: string }>) {
  try {
    const { id, matchId } = await params;
    if (!(await ownedTournament(request, id))) return err("Turnamen tidak ditemukan", 404);
    await prisma.internalMatch.delete({ where: { id: matchId } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return err(String(error), 500);
  }
}

type Fixture = { category: string; team1Id: string; team2Id: string };
type PlannedMatch = Fixture & { round: number; court: number };

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Susun fixture ke ronde/court secara acak tapi adil:
 * - tiap ronde satu tim maksimal 2 match (beda kategori)
 * - supaya semua court terpakai dan tidak ada yang menunggu lama
 * Dilakukan beberapa percobaan acak, dipilih yang ronde-nya paling sedikit.
 */
function planFixtures(fixtures: Fixture[], courtCount: number): PlannedMatch[] {
  const attempts = fixtures.length > 80 ? 25 : 250;
  let best: PlannedMatch[] | null = null;

  for (let attempt = 0; attempt < attempts; attempt++) {
    type RoundPlan = {
      slots: (Fixture | null)[];
      teamCount: Map<string, number>;
      teamCat: Set<string>;
    };
    const rounds: RoundPlan[] = [];
    const planned: PlannedMatch[] = [];

    for (const fixture of shuffle(fixtures)) {
      let placed = false;
      for (let r = 0; r < rounds.length; r++) {
        const round = rounds[r];
        if ((round.teamCount.get(fixture.team1Id) || 0) >= 2) continue;
        if ((round.teamCount.get(fixture.team2Id) || 0) >= 2) continue;
        const key1 = `${fixture.team1Id}|${fixture.category}`;
        const key2 = `${fixture.team2Id}|${fixture.category}`;
        if (round.teamCat.has(key1) || round.teamCat.has(key2)) continue;
        const courtIdx = round.slots.findIndex((s) => s === null);
        if (courtIdx < 0) continue;
        round.slots[courtIdx] = fixture;
        round.teamCount.set(fixture.team1Id, (round.teamCount.get(fixture.team1Id) || 0) + 1);
        round.teamCount.set(fixture.team2Id, (round.teamCount.get(fixture.team2Id) || 0) + 1);
        round.teamCat.add(key1);
        round.teamCat.add(key2);
        planned.push({ ...fixture, round: r + 1, court: courtIdx + 1 });
        placed = true;
        break;
      }
      if (!placed) {
        const round: RoundPlan = {
          slots: Array.from({ length: courtCount }, (_, i) => (i === 0 ? fixture : null)),
          teamCount: new Map([
            [fixture.team1Id, 1],
            [fixture.team2Id, 1],
          ]),
          teamCat: new Set([`${fixture.team1Id}|${fixture.category}`, `${fixture.team2Id}|${fixture.category}`]),
        };
        rounds.push(round);
        planned.push({ ...fixture, round: rounds.length, court: 1 });
      }
    }

    planned.sort((a, b) => a.round - b.round || a.court - b.court);
    if (!best || planned[planned.length - 1].round < best[best.length - 1].round) {
      best = planned;
      if (best[best.length - 1].round === Math.ceil(fixtures.length / courtCount)) break;
    }
  }
  return best || [];
}

/**
 * Generate jadwal acak: round-robin per kategori.
 * Untuk 4 tim: 5 kategori x 6 pertemuan tim = 30 match.
 * Pemainnya belum diisi — kategori & tim sudah terisi, nama dipilih manual.
 */
/**
 * Hapus semua pertandingan dalam satu turnamen sekaligus.
 * Wajib body { confirm: true } (dari popup konfirmasi UI).
 * body { confirm: true, dryRun: true } hanya menghitung tanpa menghapus.
 */
export async function internalMatchesDeleteAll(request: Request, { params }: Ctx<{ id: string }>) {
  try {
    const { id } = await params;
    const body = (await request.json().catch(() => ({}))) as Body;
    if (!(await ownedTournament(request, id, body))) return err("Turnamen tidak ditemukan", 404);
    if (body.confirm !== true) return err("Konfirmasi diperlukan untuk menghapus semua pertandingan", 400);

    const count = await prisma.internalMatch.count({ where: { tournamentId: id } });
    if (body.dryRun === true) {
      return NextResponse.json({ deleted: 0, matched: count, dryRun: true });
    }
    const result = await prisma.internalMatch.deleteMany({ where: { tournamentId: id } });
    return NextResponse.json({ deleted: result.count, matched: count });
  } catch (error) {
    return err(String(error), 500);
  }
}

/**
 * Isi pemain otomatis untuk slot yang masih kosong.
 * Aturan: pilih pemain dari tim & class sesuai kategori, yang paling jarang
 * main (acak bila seri), dan tidak dipakai dua kali dalam ronde yang sama.
 * Slot yang sudah terisi manual dan match yang sudah ada skor tidak disentuh.
 */
export async function internalMatchesAutoFill(request: Request, { params }: Ctx<{ id: string }>) {
  try {
    const { id } = await params;
    const tournament = await ownedTournament(request, id);
    if (!tournament) return err("Turnamen tidak ditemukan", 404);

    const [players, matches] = await Promise.all([
      prisma.internalPlayer.findMany({ where: { tournamentId: id } }),
      prisma.internalMatch.findMany({
        where: { tournamentId: id },
        orderBy: [{ round: "asc" }, { court: "asc" }, { createdAt: "asc" }],
      }),
    ]);

    const assignedCount = new Map<string, number>();
    const usedInRound = new Map<number, Set<string>>();
    const pairHistory = new Set<string>();
    const pairKey = (a: string, b: string) => [a, b].sort().join("|");

    const roundUsed = (round: number) => {
      let set = usedInRound.get(round);
      if (!set) { set = new Set(); usedInRound.set(round, set); }
      return set;
    };
    const notePair = (a: string | null, b: string | null) => {
      if (a && b) pairHistory.add(pairKey(a, b));
    };

    for (const m of matches) {
      [m.p1aId, m.p1bId, m.p2aId, m.p2bId].forEach((pid) => {
        if (!pid) return;
        assignedCount.set(pid, (assignedCount.get(pid) || 0) + 1);
        roundUsed(m.round).add(pid);
      });
      notePair(m.p1aId, m.p1bId);
      notePair(m.p2aId, m.p2bId);
    }

    let filledSlots = 0;
    let unfilledSlots = 0;
    let filledMatches = 0;
    let skippedScoreMatches = 0;

    for (const m of matches) {
      if (m.score1 !== null || m.score2 !== null) { skippedScoreMatches++; continue; }

      const next = { p1aId: m.p1aId, p1bId: m.p1bId, p2aId: m.p2aId, p2bId: m.p2bId };
      const matchAssigned = new Set<string>();
      let changed = false;

      const sides = [
        { teamId: m.team1Id, category: m.category1, keys: ["p1aId", "p1bId"] as const },
        { teamId: m.team2Id, category: m.category2, keys: ["p2aId", "p2bId"] as const },
      ];

      for (const side of sides) {
        const values: (string | null)[] = [next[side.keys[0]], next[side.keys[1]]];
        const expected = categoryClasses(side.category);

        if (!side.teamId || !expected) {
          unfilledSlots += values.filter((v) => !v).length;
          values.forEach((v) => { if (v) matchAssigned.add(v); });
          continue;
        }

        for (let idx = 0; idx < 2; idx++) {
          if (values[idx]) { matchAssigned.add(values[idx]!); continue; }
          const required = expected[idx];
          const used = roundUsed(m.round);
          let candidates = players.filter(
            (p) => p.teamId === side.teamId && p.class === required && !used.has(p.id) && !matchAssigned.has(p.id)
          );
          if (!candidates.length) { unfilledSlots++; continue; }

          // Prioritas utama: paling jarang main. Di antara yang seri, utamakan
          // pasangan yang belum pernah main bersama, lalu acak.
          const minCount = Math.min(...candidates.map((c) => assignedCount.get(c.id) || 0));
          let pool = candidates.filter((c) => (assignedCount.get(c.id) || 0) === minCount);
          if (idx === 1 && values[0]) {
            const fresh = pool.filter((c) => !pairHistory.has(pairKey(values[0]!, c.id)));
            if (fresh.length) pool = fresh;
          }
          const pick = pool[Math.floor(Math.random() * pool.length)];

          values[idx] = pick.id;
          assignedCount.set(pick.id, (assignedCount.get(pick.id) || 0) + 1);
          used.add(pick.id);
          matchAssigned.add(pick.id);
          filledSlots++;
          changed = true;
        }

        notePair(values[0], values[1]);
        next[side.keys[0]] = values[0];
        next[side.keys[1]] = values[1];
      }

      if (!changed) continue;
      const result = evaluateMatch(
        { team1Id: m.team1Id, team2Id: m.team2Id, p1aId: next.p1aId, p1bId: next.p1bId, p2aId: next.p2aId, p2bId: next.p2bId, score1: m.score1, score2: m.score2 },
        tournament.targetScore
      );
      await prisma.internalMatch.update({
        where: { id: m.id },
        data: { ...next, status: result.status, winnerTeam: result.winnerTeam },
      });
      filledMatches++;
    }

    return NextResponse.json({ filledMatches, filledSlots, unfilledSlots, skippedScoreMatches });
  } catch (error) {
    return err(String(error), 500);
  }
}

export async function internalGenerate(request: Request, { params }: Ctx<{ id: string }>) {
  try {
    const { id } = await params;
    const body = (await request.json().catch(() => ({}))) as Body;
    const tournament = await ownedTournament(request, id, body);
    if (!tournament) return err("Turnamen tidak ditemukan", 404);

    const teams = await prisma.internalTeam.findMany({
      where: { tournamentId: id },
      orderBy: { createdAt: "asc" },
    });
    if (teams.length < 2) return err("Butuh minimal 2 tim untuk generate jadwal");

    const existing = await prisma.internalMatch.findMany({ where: { tournamentId: id } });
    const filled = existing.filter(
      (m) => m.team1Id || m.team2Id || m.p1aId || m.p1bId || m.p2aId || m.p2bId || m.score1 !== null || m.score2 !== null || m.status === "SELESAI"
    );
    const force = body.force === true;
    if (filled.length && !force) {
      return err("Sudah ada pertandingan yang terisi. Hapus/generate ulang dengan konfirmasi untuk menimpa", 409);
    }

    const fixtures: Fixture[] = [];
    for (const category of parsePairCategories(tournament.pairCategories)) {
      for (let i = 0; i < teams.length; i++) {
        for (let j = i + 1; j < teams.length; j++) {
          fixtures.push({ category, team1Id: teams[i].id, team2Id: teams[j].id });
        }
      }
    }

    const planned = planFixtures(fixtures, Math.max(1, tournament.courtCount));
    const roundsUsed = planned.length ? planned[planned.length - 1].round : 0;

    await prisma.$transaction(async (tx) => {
      await tx.internalMatch.deleteMany({ where: { tournamentId: id } });
      await tx.internalMatch.createMany({
        data: planned.map((m) => ({
          tournamentId: id,
          round: m.round,
          court: m.court,
          team1Id: m.team1Id,
          team2Id: m.team2Id,
          category1: m.category,
          category2: m.category,
          status: "BELUM LENGKAP",
        })),
      });
    });

    return NextResponse.json({
      created: planned.length,
      total: planned.length,
      rounds: roundsUsed,
      overwritten: existing.length,
    });
  } catch (error) {
    return err(String(error), 500);
  }
}

export async function internalRecalculate(request: Request, { params }: Ctx<{ id: string }>) {
  try {
    const { id } = await params;
    const tournament = await ownedTournament(request, id);
    if (!tournament) return err("Turnamen tidak ditemukan", 404);
    const matches = await prisma.internalMatch.findMany({ where: { tournamentId: id } });
    let updated = 0;
    for (const match of matches) {
      const result = evaluateMatch(match, tournament.targetScore);
      if (result.status !== match.status || result.winnerTeam !== match.winnerTeam) {
        await prisma.internalMatch.update({
          where: { id: match.id },
          data: { status: result.status, winnerTeam: result.winnerTeam },
        });
        updated++;
      }
    }
    return NextResponse.json({ updated, total: matches.length });
  } catch (error) {
    return err(String(error), 500);
  }
}
