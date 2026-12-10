"use client";

import { useEffect, useRef } from "react";

export function useWakeLock() {
  const sentinel = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    // Browser bisa menolak Wake Lock (misalnya tanpa user gesture, di iframe,
    // atau saat izin tidak diberikan). Semua penolakan sengaja diabaikan agar
    // tidak muncul sebagai error di console.
    async function request() {
    if (!("wakeLock" in navigator)) return;
      try {
        const lock = await navigator.wakeLock.request("screen");
        sentinel.current = lock;
        lock.addEventListener("release", () => {
          if (document.visibilityState === "visible") void request();
        });
      } catch {
        sentinel.current = null;
      }
    }

    void request();
    const onVisibility = () => {
      if (document.visibilityState === "visible" && !sentinel.current?.released) void request();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      sentinel.current?.release().catch(() => {});
      sentinel.current = null;
    };
  }, []);
}
