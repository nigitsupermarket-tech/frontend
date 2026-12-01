// frontend/src/lib/queryCache.ts
//
// Persistent stale-while-revalidate cache for fetched data, backed by
// localStorage. Goal: the app loads its (mostly unchanging) data ONCE and
// then serves it locally, so repeat visits and page navigations don't spend
// Vercel function invocations.
//
//   age < ttl            → served from cache, NO network request at all
//   ttl ≤ age < staleMax → served from cache instantly + refreshed quietly in
//                          the background (onUpdate delivers the fresh data)
//   older / missing      → fetched (and cached)
//   fetch fails          → whatever is cached is served, however old
//
// Safe by construction: corrupted entries are ignored, a full or blocked
// localStorage never throws (oldest entries are evicted, then it falls back to
// memory), concurrent callers share one request, and bumping `version`
// invalidates everything. Only keys under the "nt:" prefix are ever touched.
//
// Only use it for data that is fine to be a few minutes old (catalog,
// categories, settings…). Never for orders, stock figures an admin acts on,
// POS, reports or anything user-private without a per-user key.

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  key(index: number): string | null;
  readonly length: number;
}

export interface GetOptions<T> {
  /** Fresh window (ms): within it, no network request is made. */
  ttl: number;
  /** Max age (ms) at which stale data may still be shown instantly. Default 24h. */
  staleMax?: number;
  /** Called when a background refresh brings new data. */
  onUpdate?: (data: T) => void;
}

interface Entry<T> { v: string; at: number; d: T }

const PREFIX = "nt:";
const DAY = 24 * 60 * 60 * 1000;

export function createQueryCache(opts: {
  storage: StorageLike | null;
  now?: () => number;
  version?: string;
}) {
  const storage = opts.storage;
  const now = opts.now ?? Date.now;
  const version = opts.version ?? "v1";
  const keyOf = (k: string) => `${PREFIX}${version}:${k}`;
  const mem = new Map<string, Entry<any>>();
  const inflight = new Map<string, Promise<any>>();

  const safe = <R,>(fn: () => R, fallback: R): R => {
    try { return fn(); } catch { return fallback; }
  };

  const ownKeys = (): string[] => {
    if (!storage) return [];
    return safe(() => {
      const out: string[] = [];
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (k && k.startsWith(PREFIX)) out.push(k);
      }
      return out;
    }, []);
  };

  const read = <T,>(key: string): Entry<T> | null => {
    const fk = keyOf(key);
    const m = mem.get(fk);
    if (m) return m;
    if (!storage) return null;
    const raw = safe(() => storage.getItem(fk), null);
    if (!raw) return null;
    try {
      const e = JSON.parse(raw);
      if (e && e.v === version && typeof e.at === "number" && "d" in e) {
        mem.set(fk, e);
        return e as Entry<T>;
      }
    } catch { /* corrupted → treat as a miss */ }
    return null;
  };

  const evictOldest = (): boolean => {
    const keys = ownKeys();
    if (keys.length === 0) return false;
    let victim = keys[0];
    let oldest = Infinity;
    for (const k of keys) {
      // Entries from other versions are dead weight — evict those first.
      if (!k.startsWith(`${PREFIX}${version}:`)) { victim = k; oldest = -Infinity; break; }
      const at = safe(() => (JSON.parse(storage!.getItem(k) || "{}") as any).at, 0) ?? 0;
      if (at < oldest) { oldest = at; victim = k; }
    }
    safe(() => storage!.removeItem(victim), undefined);
    mem.delete(victim);
    return true;
  };

  const write = <T,>(key: string, data: T) => {
    const entry: Entry<T> = { v: version, at: now(), d: data };
    const fk = keyOf(key);
    mem.set(fk, entry);
    if (!storage) return;
    let json: string;
    try { json = JSON.stringify(entry); } catch { return; }
    for (;;) {
      try { storage.setItem(fk, json); return; } catch {
        // Quota full (or storage blocked): make room, else give up quietly —
        // the in-memory copy still serves this session.
        if (!evictOldest()) return;
      }
    }
  };

  function revalidate<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
    const existing = inflight.get(key);
    if (existing) return existing;
    const p = fetcher()
      .then((data) => { write(key, data); return data; })
      .finally(() => { inflight.delete(key); });
    inflight.set(key, p);
    return p;
  }

  async function cachedGet<T>(key: string, fetcher: () => Promise<T>, o: GetOptions<T>): Promise<T> {
    const entry = read<T>(key);
    const staleMax = o.staleMax ?? DAY;
    if (entry) {
      const age = now() - entry.at;
      if (age < o.ttl) return entry.d;
      if (age < staleMax) {
        const before = JSON.stringify(entry.d);
        revalidate(key, fetcher)
          .then((fresh) => { if (o.onUpdate && JSON.stringify(fresh) !== before) o.onUpdate(fresh); })
          .catch(() => { /* keep showing stale data */ });
        return entry.d;
      }
    }
    try {
      return await revalidate(key, fetcher);
    } catch (err) {
      if (entry) return entry.d; // offline: old data beats an error page
      throw err;
    }
  }

  const peek = <T,>(key: string): T | undefined => read<T>(key)?.d;

  const removeWhere = (match: (fullKey: string) => boolean) => {
    for (const k of [...mem.keys()]) if (match(k)) mem.delete(k);
    for (const k of ownKeys()) if (match(k)) safe(() => storage!.removeItem(k), undefined);
  };

  return {
    cachedGet,
    peek,
    invalidate: (key: string) => removeWhere((k) => k === keyOf(key)),
    invalidatePrefix: (prefix: string) => removeWhere((k) => k.startsWith(keyOf(prefix))),
    clearAll: () => { removeWhere((k) => k.startsWith(PREFIX)); mem.clear(); },
  };
}

// ── app-wide singleton ──────────────────────────────────────────────────────
function browserStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try { return window.localStorage; } catch { return null; }
}

/** Bump `version` whenever the shape of cached payloads changes. */
export const queryCache = createQueryCache({ storage: browserStorage(), version: "v1" });
