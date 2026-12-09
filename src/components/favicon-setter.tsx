"use client";

import { useEffect } from "react";

const FAVICON_CACHE_KEY = "app_favicon_cache";
const FAVICON_TTL_MS = 24 * 60 * 60 * 1000;

function applyFavicon(favicon: string | null) {
  if (!favicon) return;
  let link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
  if (!link) {
    link = document.createElement("link");
    link.rel = "icon";
    document.head.appendChild(link);
  }
  link.href = favicon;
}

export default function FaviconSetter() {
  useEffect(() => {
    try {
      const raw = localStorage.getItem(FAVICON_CACHE_KEY);
      if (raw) {
        const cached = JSON.parse(raw) as { favicon?: string | null; ts?: number };
        if (cached.ts && Date.now() - cached.ts < FAVICON_TTL_MS) {
          applyFavicon(cached.favicon || null);
          return;
        }
      }
    } catch {}

    fetch("/api/app-config")
      .then((r) => r.json())
      .then((config) => {
        const favicon = config?.favicon || null;
        applyFavicon(favicon);
        try {
          localStorage.setItem(FAVICON_CACHE_KEY, JSON.stringify({ favicon, ts: Date.now() }));
        } catch {}
      })
      .catch(() => {});
  }, []);

  return null;
}