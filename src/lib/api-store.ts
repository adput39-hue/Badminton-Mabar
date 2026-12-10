import { useState, useEffect, useCallback, useRef } from "react";
import { getClientPbId } from "@/lib/tenant";

/* ------------------------------------------------------------------ */
/* Cache GET + dedupe request                                          */
/* Tujuan: pindah-pindah halaman tidak memanggil API berulang kali.     */
/* Data tetap segar karena TTL pendek & polling bypass.                 */
/* ------------------------------------------------------------------ */
const CACHE_TTL_MS = 15000;
type CacheEntry = { data: unknown; ts: number };
const getCache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<unknown>>();

function cacheKey(url: string) {
  return `${getClientPbId() || "default"}|${url}`;
}

function readCache<T>(url: string): T | null {
  const entry = getCache.get(cacheKey(url));
  if (!entry) return null;
  if (Date.now() - entry.ts > CACHE_TTL_MS) return null;
  return entry.data as T;
}

function writeCache(url: string, data: unknown) {
  getCache.set(cacheKey(url), { data, ts: Date.now() });
}

/** Hapus cache. Tanpa argumen = semua cache (dipakai setelah mutation). */
export function clearApiCache(urlPrefix?: string) {
  if (!urlPrefix) { getCache.clear(); return; }
  for (const key of [...getCache.keys()]) {
    if (key.includes(urlPrefix)) getCache.delete(key);
  }
}

async function cachedGet<T>(url: string, force = false): Promise<T> {
  const key = cacheKey(url);
  if (!force) {
    const hit = readCache<T>(url);
    if (hit !== null) return hit;
    const pending = inflight.get(key);
    if (pending) return pending as Promise<T>;
  }
  const promise = apiFetch<T>(url)
    .then((data) => {
      writeCache(url, data);
      return data;
    })
    .finally(() => { inflight.delete(key); });
  inflight.set(key, promise);
  return promise;
}

/* Overlay loading global: request yang berlangsung >400ms menampilkan spinner di tengah. */
type ApiLoadingListener = (visible: boolean) => void;
const apiLoadingListeners = new Set<ApiLoadingListener>();
let apiPendingCount = 0;
let apiLoadingVisible = false;
let apiLoadingTimer: ReturnType<typeof setTimeout> | null = null;

function emitApiLoading(visible: boolean) {
  if (apiLoadingVisible === visible) return;
  apiLoadingVisible = visible;
  apiLoadingListeners.forEach((l) => l(visible));
}

function beginApiRequest() {
  apiPendingCount++;
  if (apiPendingCount === 1) {
    apiLoadingTimer = setTimeout(() => {
      if (apiPendingCount > 0 && apiLoadingSuppressCount === 0) emitApiLoading(true);
    }, 400);
  }
}

function endApiRequest() {
  apiPendingCount = Math.max(0, apiPendingCount - 1);
  if (apiPendingCount === 0) {
    if (apiLoadingTimer) {
      clearTimeout(apiLoadingTimer);
      apiLoadingTimer = null;
    }
    emitApiLoading(false);
  }
}

export function subscribeApiLoading(listener: ApiLoadingListener): () => void {
  apiLoadingListeners.add(listener);
  listener(apiLoadingVisible);
  return () => { apiLoadingListeners.delete(listener); };
}

/**
 * Matikan sementara overlay loading global (mis. di Match Controller yang
 * punya auto-refresh berkala dan sudah punya spinner sendiri).
 * Kembalikan fungsi untuk mengaktifkan lagi.
 */
let apiLoadingSuppressCount = 0;
export function suppressApiLoading(): () => void {
  apiLoadingSuppressCount++;
  if (apiLoadingVisible) emitApiLoading(false);
  return () => { apiLoadingSuppressCount = Math.max(0, apiLoadingSuppressCount - 1); };
}

export async function apiFetch<T>(url: string, options?: RequestInit): Promise<T> {
  beginApiRequest();
  try {
    const pbId = getClientPbId();
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (pbId) headers["x-pb-id"] = pbId;

    let res: Response;
    try {
      res = await fetch(url, { headers, ...options });
    } catch (e) {
      throw new Error("Network error");
    }
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`API error: ${res.status} ${options?.method || "GET"} ${url}${text ? ` - ${text}` : ""}`);
    }
    return await res.json();
  } finally {
    endApiRequest();
  }
}

export function useApi<T extends { id: string }>(resource: string, query = "", refreshMs = 0) {
  const url = `/api/${resource}${query}`;
  const [items, setItems] = useState<T[]>(() => readCache<T[]>(url) || []);
  const [loaded, setLoaded] = useState(() => readCache<T[]>(url) !== null);

  const fetchData = useCallback(async (force = false) => {
    try {
      const data = await cachedGet<T[]>(url, force);
      setItems(data);
      return data;
    } catch (err) {
      console.error(err);
      return null as unknown as T[];
    } finally {
      setLoaded(true);
    }
  }, [url]);

  useEffect(() => {
    fetchData(readCache<T[]>(url) === null);
    if (refreshMs <= 0) return;
    const poll = setInterval(() => { if (document.visibilityState === "visible") fetchData(true); }, refreshMs);
    const onVisible = () => { if (document.visibilityState === "visible") fetchData(true); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { clearInterval(poll); document.removeEventListener("visibilitychange", onVisible); };
  }, [fetchData, refreshMs]);

  const refresh = useCallback(async () => {
    return fetchData(true);
  }, [fetchData]);

  const add = useCallback(
    async (data: Record<string, unknown>) => {
      const item = await apiFetch<T>(url, {
        method: "POST",
        body: JSON.stringify(data),
      });
      setItems((prev) => [item, ...prev]);
      return item;
    },
    [url]
  );

  const baseUrl = `/api/${resource}`;

  const update = useCallback(
    async (id: string, data: Record<string, unknown>) => {
      const item = await apiFetch<T>(`${baseUrl}/${id}`, {
        method: "PUT",
        body: JSON.stringify(data),
      });
      setItems((prev) => prev.map((i) => (i.id === id ? item : i)));
      return item;
    },
    [baseUrl]
  );

  const remove = useCallback(
    async (id: string) => {
      await apiFetch(`${baseUrl}/${id}`, { method: "DELETE" });
      setItems((prev) => prev.filter((i) => i.id !== id));
    },
    [baseUrl]
  );

  const batch = useCallback(
    async (data: Record<string, unknown>, subPath = "batch-upsert") => {
      const res = await apiFetch<T[]>(`${baseUrl}/${subPath}`, {
        method: "POST",
        body: JSON.stringify(data),
      });
      setItems((prev) => {
        const map = new Map(prev.map((i) => [i.id, i]));
        res.forEach((i) => map.set(i.id, i));
        return Array.from(map.values());
      });
      return res;
    },
    [baseUrl]
  );

  const getById = useCallback(
    (id: string) => items.find((item) => item.id === id),
    [items]
  );

  const getWhere = useCallback(
    (predicate: (item: T) => boolean) => items.filter(predicate),
    [items]
  );

  return { items, loaded, refresh, add, update, remove, batch, getById, getWhere };
}

export interface ControlData {
  schedules: import("./api-types").ApiSchedule[];
  members: import("./api-types").ApiMember[];
  matches: import("./api-types").ApiMatch[];
  tournaments: import("./api-types").ApiTournament[];
  teams: import("./api-types").ApiTeam[];
  attendances: import("./api-types").ApiAttendance[];
}

export function useControlData(refreshMs = 60000) {
  const [data, setData] = useState<ControlData>(() => readCache<ControlData>("/api/control-data") || { schedules: [], members: [], matches: [], tournaments: [], teams: [], attendances: [] });
  const [loaded, setLoaded] = useState(() => readCache<ControlData>("/api/control-data") !== null);
  const timerRef = useRef<ReturnType<typeof setInterval>>(undefined);
  const fetchSeqRef = useRef(0);

  const fetchData = useCallback(async (force = false) => {
    const seq = ++fetchSeqRef.current;
    try {
      const result = await cachedGet<ControlData>("/api/control-data", force);
      if (seq === fetchSeqRef.current) setData(result);
      return result;
    } catch (err) {
      console.error(err);
      return null;
    } finally {
      if (seq === fetchSeqRef.current) setLoaded(true);
    }
  }, []);

  useEffect(() => {
    fetchData(readCache<ControlData>("/api/control-data") === null);
    if (refreshMs <= 0) return;
    timerRef.current = setInterval(() => { if (document.visibilityState === "visible") fetchData(true); }, refreshMs);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [fetchData, refreshMs]);

  // "Refresh" selalu memaksa request baru (konsisten dengan useApi.refresh).
  const refresh = useCallback(() => fetchData(true), [fetchData]);

  return { ...data, loaded, refresh };
}
