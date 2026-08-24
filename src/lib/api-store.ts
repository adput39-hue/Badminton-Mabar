import { useState, useEffect, useCallback, useRef } from "react";
import { getClientPbId } from "@/lib/tenant";

async function apiFetch<T>(url: string, options?: RequestInit): Promise<T> {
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
  return res.json();
}

export function useApi<T extends { id: string }>(resource: string, query = "", refreshMs = 0) {
  const [items, setItems] = useState<T[]>([]);
  const [loaded, setLoaded] = useState(false);
  const url = `/api/${resource}${query}`;

  const fetchData = useCallback(async () => {
    try {
      const data = await apiFetch<T[]>(url);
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
    fetchData();
    if (refreshMs <= 0) return;
    const poll = setInterval(fetchData, refreshMs);
    const onVisible = () => { if (document.visibilityState === "visible") fetchData(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { clearInterval(poll); document.removeEventListener("visibilitychange", onVisible); };
  }, [fetchData, refreshMs]);

  const refresh = useCallback(async () => {
    return fetchData();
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
}

export function useControlData(refreshMs = 60000) {
  const [data, setData] = useState<ControlData>({ schedules: [], members: [], matches: [], tournaments: [], teams: [] });
  const [loaded, setLoaded] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval>>(undefined);
  const fetchSeqRef = useRef(0);

  const fetchData = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    try {
      const result = await apiFetch<ControlData>("/api/control-data");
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
    fetchData();
    if (refreshMs <= 0) return;
    timerRef.current = setInterval(fetchData, refreshMs);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [fetchData, refreshMs]);

  return { ...data, loaded, refresh: fetchData };
}
