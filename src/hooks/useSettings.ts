// src/hooks/useSettings.ts
"use client";

import { useState, useEffect } from "react";
import { SiteSettings } from "@/types";
import {
  cachedApiGet,
  peekCached,
  invalidateCached,
  TTL,
} from "@/lib/cachedApi";

// Site settings ride the shared persistent cache (lib/queryCache.ts): they are
// stored in localStorage, so a returning visitor gets them instantly with no
// request while fresh (10 min), and a quiet background refresh afterwards.
// The home hero reads the same "/settings" entry, so it is fetched once.

const URL = "/settings";
const extract = (res: any): Partial<SiteSettings> => res?.data?.settings ?? {};

/** Call this after admin saves settings so the next read re-fetches */
export function invalidateSettingsCache() {
  invalidateCached(URL);
}

export function useSettings() {
  // Initialise synchronously from the persisted cache so pages render
  // immediately, even on the first paint after a full reload.
  const initial = extract(peekCached(URL));
  const [settings, setSettings] = useState<Partial<SiteSettings>>(initial);
  const [isLoading, setIsLoading] = useState(Object.keys(initial).length === 0);

  useEffect(() => {
    let alive = true;
    cachedApiGet<any>(URL, TTL.settings, (fresh) => {
      if (alive) setSettings(extract(fresh));
    })
      .then((res) => { if (alive) setSettings(extract(res)); })
      .catch(() => {}) // keep whatever we already have
      .finally(() => { if (alive) setIsLoading(false); });
    return () => { alive = false; };
  }, []);

  return { settings, isLoading };
}
