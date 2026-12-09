import * as internalApi from "@/lib/internal-api";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
// Supabase berada di ap-southeast-1 (Singapore) — function di region yang sama.
export const preferredRegion = "sin1";

type RouteCtx = { path?: string[] };

/**
 * Route khusus Turn Int (/api/internal/*).
 * Dipisahkan dari catch-all agar cold start ringan (tidak memuat handler lain).
 */
async function dispatch(request: Request, path: string[], method: string): Promise<Response> {
  const p = path.map((s) => decodeURIComponent(s));
  const b = p[0];
  const c = p[1];
  const d = p[2];

  const one = { params: Promise.resolve({ id: b }) };
  const teamCtx = { params: Promise.resolve({ id: b, teamId: d }) };
  const playerCtx = { params: Promise.resolve({ id: b, playerId: d }) };
  const matchCtx = { params: Promise.resolve({ id: b, matchId: d }) };

  if (!b) {
    if (method === "GET") return internalApi.internalList(request);
    if (method === "POST") return internalApi.internalCreate(request);
  } else if (b === "players" && !c) {
    // Picker peserta Jadwal: semua pemain Turn Int se-PB + tambah manual.
    if (method === "GET") return internalApi.internalPlayersAll(request);
    if (method === "POST") return internalApi.internalPlayerCreateForPb(request);
  } else if (!c) {
    if (method === "GET") return internalApi.internalDetail(request, one);
    if (method === "PUT") return internalApi.internalUpdate(request, one);
    if (method === "DELETE") return internalApi.internalDelete(request, one);
  } else if (c === "reset") {
    if (method === "POST") return internalApi.internalReset(request, one);
  } else if (c === "generate") {
    if (method === "POST") return internalApi.internalGenerate(request, one);
  } else if (c === "recalculate") {
    if (method === "POST") return internalApi.internalRecalculate(request, one);
  } else if (c === "teams") {
    if (!d && method === "POST") return internalApi.internalTeamCreate(request, one);
    if (d) {
      if (method === "PUT") return internalApi.internalTeamUpdate(request, teamCtx);
      if (method === "DELETE") return internalApi.internalTeamDelete(request, teamCtx);
    }
  } else if (c === "players") {
    if (!d && method === "POST") return internalApi.internalPlayerCreate(request, one);
    if (d === "import" && method === "POST") return internalApi.internalPlayersImport(request, one);
    if (d === "delete-all" && method === "POST") return internalApi.internalPlayersDeleteAll(request, one);
    if (d === "auto-assign" && method === "POST") return internalApi.internalPlayersAutoAssign(request, one);
    if (d && d !== "import" && d !== "auto-assign") {
      if (method === "PUT") return internalApi.internalPlayerUpdate(request, playerCtx);
      if (method === "DELETE") return internalApi.internalPlayerDelete(request, playerCtx);
    }
  } else if (c === "matches") {
    if (!d && method === "POST") return internalApi.internalMatchCreate(request, one);
    if (d === "delete-all" && method === "POST") return internalApi.internalMatchesDeleteAll(request, one);
    if (d === "auto-fill-players" && method === "POST") return internalApi.internalMatchesAutoFill(request, one);
    if (d) {
      if (method === "PUT") return internalApi.internalMatchUpdate(request, matchCtx);
      if (method === "DELETE") return internalApi.internalMatchDelete(request, matchCtx);
    }
  }

  return Response.json({ error: "Not found" }, { status: 404 });
}

export async function GET(request: Request, { params }: { params: Promise<RouteCtx> }) {
  const { path = [] } = await params;
  return dispatch(request, path, "GET");
}

export async function POST(request: Request, { params }: { params: Promise<RouteCtx> }) {
  const { path = [] } = await params;
  return dispatch(request, path, "POST");
}

export async function PUT(request: Request, { params }: { params: Promise<RouteCtx> }) {
  const { path = [] } = await params;
  return dispatch(request, path, "PUT");
}

export async function DELETE(request: Request, { params }: { params: Promise<RouteCtx> }) {
  const { path = [] } = await params;
  return dispatch(request, path, "DELETE");
}
