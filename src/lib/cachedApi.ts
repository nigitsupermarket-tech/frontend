// frontend/src/lib/cachedApi.ts
//
// apiGet with the persistent stale-while-revalidate cache (lib/queryCache.ts).
// Use ONLY for public storefront / reference data that may be a few minutes
// old. Orders, stock an admin acts on, POS, reports and other private data
// must keep using plain apiGet.
import { apiGet } from "@/lib/api";
import { queryCache } from "@/lib/queryCache";
import { useAuthStore } from "@/store/authStore";

const MIN = 60_000;

/** How long data counts as fresh (no network request at all). */
export const TTL = {
  /** Site settings, logo, contact info. */
  settings: 10 * MIN,
  /** Categories, brands — change rarely. */
  reference: 30 * MIN,
  /** Product lists/details — shown instantly, refreshed in the background after 3 min. */
  catalog: 3 * MIN,
  /** Blog posts, reviews. */
  content: 10 * MIN,
} as const;

// Responses can differ per signed-in user (pricing/visibility), so the cache
// is keyed per user: signing out/in can never show someone else's cached data.
const scope = () => {
  const u = useAuthStore.getState().user as any;
  return u?.id ? `u:${u.id}` : "guest";
};

export const cacheKey = (url: string) => `${scope()}|${url}`;

export function cachedApiGet<T = any>(
  url: string,
  ttl: number = TTL.reference,
  onUpdate?: (data: T) => void,
): Promise<T> {
  return queryCache.cachedGet<T>(cacheKey(url), () => apiGet<T>(url), { ttl, onUpdate });
}

/** Synchronous read of whatever is cached (undefined if nothing). */
export const peekCached = <T = any>(url: string): T | undefined =>
  queryCache.peek<T>(cacheKey(url));

/** Drop a cached URL (e.g. after an admin edit). */
export const invalidateCached = (url: string) => queryCache.invalidate(cacheKey(url));

/** Drop every cached URL starting with `prefix` for the current user. */
export const invalidateCachedPrefix = (prefix: string) =>
  queryCache.invalidatePrefix(cacheKey(prefix));

/** Wipe all persisted data (call on logout if you want a clean slate). */
export const clearAllCached = () => queryCache.clearAll();
