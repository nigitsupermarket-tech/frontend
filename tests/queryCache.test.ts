// Run (from backend/): npx tsx ../frontend/tests/queryCache.test.ts
import assert from "node:assert/strict";
import { createQueryCache, type StorageLike } from "../src/lib/queryCache";

class MemStorage implements StorageLike {
  m = new Map<string, string>();
  quota = Infinity; // total chars allowed
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string) {
    const used = [...this.m.entries()].filter(([kk]) => kk !== k).reduce((n, [, vv]) => n + vv.length, 0);
    if (used + v.length > this.quota) throw Object.assign(new Error("QuotaExceededError"), { name: "QuotaExceededError" });
    this.m.set(k, v);
  }
  removeItem(k: string) { this.m.delete(k); }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  get length() { return this.m.size; }
}
const sleep = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const MIN = 60_000;

(async () => {
  let t = 1_000_000;
  const mk = (storage: StorageLike | null = new MemStorage()) =>
    createQueryCache({ storage, now: () => t, version: "v1" });

  // ── miss → fetch → cached; fresh hit → NO network ──
  {
    const c = mk(); let calls = 0;
    const f = async () => { calls++; return { n: calls }; };
    assert.deepEqual(await c.cachedGet("k", f, { ttl: 5 * MIN }), { n: 1 });
    t += 4 * MIN;
    assert.deepEqual(await c.cachedGet("k", f, { ttl: 5 * MIN }), { n: 1 }, "fresh → served from cache");
    assert.equal(calls, 1, "no network while fresh");
  }
  // ── persists across 'page loads' (new cache instance, same storage) ──
  {
    const s = new MemStorage(); let calls = 0;
    const f = async () => { calls++; return ["a"]; };
    await mk(s).cachedGet("k", f, { ttl: 5 * MIN });
    const reloaded = mk(s);
    assert.deepEqual(await reloaded.cachedGet("k", f, { ttl: 5 * MIN }), ["a"]);
    assert.equal(calls, 1, "survives reload — app 'loads only once'");
  }
  // ── stale → returns cached instantly AND revalidates in background ──
  {
    const c = mk(); let calls = 0; const updates: any[] = [];
    const f = async () => ({ v: ++calls });
    await c.cachedGet("k", f, { ttl: MIN });
    t += 2 * MIN;
    const got = await c.cachedGet("k", f, { ttl: MIN, onUpdate: (d) => updates.push(d) });
    assert.deepEqual(got, { v: 1 }, "stale value returned immediately");
    await sleep();
    assert.equal(calls, 2, "background refresh happened");
    assert.deepEqual(updates, [{ v: 2 }], "caller is told about the fresh data");
    assert.deepEqual(await c.cachedGet("k", f, { ttl: MIN }), { v: 2 }, "next read is fresh again");
    assert.equal(calls, 2);
  }
  // ── older than staleMax → must wait for network ──
  {
    const c = mk(); let calls = 0; const f = async () => ({ v: ++calls });
    await c.cachedGet("k", f, { ttl: MIN, staleMax: 10 * MIN });
    t += 11 * MIN;
    assert.deepEqual(await c.cachedGet("k", f, { ttl: MIN, staleMax: 10 * MIN }), { v: 2 });
  }
  // ── network failure: serve stale if we have it, else throw ──
  {
    const c = mk();
    await c.cachedGet("k", async () => "old", { ttl: MIN, staleMax: 60 * MIN });
    t += 5 * MIN;
    const boom = async () => { throw new Error("offline"); };
    assert.equal(await c.cachedGet("k", boom, { ttl: MIN, staleMax: 60 * MIN }), "old", "stale served when background refresh fails");
    t += 120 * MIN; // past staleMax but data still on disk
    assert.equal(await c.cachedGet("k", boom, { ttl: MIN, staleMax: 60 * MIN }), "old", "offline fallback beats an error");
    await assert.rejects(mk().cachedGet("nothing", boom, { ttl: MIN }), /offline/, "no cache + no network → error");
  }
  // ── concurrent callers share one request ──
  {
    const c = mk(); let calls = 0;
    const f = async () => { calls++; await sleep(10); return "x"; };
    const r = await Promise.all([1, 2, 3].map(() => c.cachedGet("k", f, { ttl: MIN })));
    assert.deepEqual(r, ["x", "x", "x"]); assert.equal(calls, 1, "in-flight dedupe");
  }
  // ── a failed fetch is not cached and doesn't wedge later calls ──
  {
    const c = mk(); let n = 0;
    await assert.rejects(c.cachedGet("k", async () => { n++; throw new Error("x"); }, { ttl: MIN }));
    assert.equal(await c.cachedGet("k", async () => "ok", { ttl: MIN }), "ok");
  }
  // ── corrupted / foreign / old-version entries are ignored, never crash ──
  {
    const s = new MemStorage(); const c = mk(s);
    s.setItem("nt:v1:bad", "{not json");
    s.setItem("nt:v1:odd", JSON.stringify({ nope: 1 }));
    assert.equal(await c.cachedGet("bad", async () => "fresh", { ttl: MIN }), "fresh");
    assert.equal(await c.cachedGet("odd", async () => "fresh2", { ttl: MIN }), "fresh2");
    const old = createQueryCache({ storage: s, now: () => t, version: "v0" });
    await old.cachedGet("k", async () => "v0data", { ttl: MIN });
    assert.equal(await c.cachedGet("k", async () => "v1data", { ttl: MIN }), "v1data", "version bump invalidates");
  }
  // ── storage full → evicts oldest entries and still works; never throws ──
  {
    const s = new MemStorage(); const c = mk(s);
    for (let i = 0; i < 5; i++) { t += 1000; await c.cachedGet(`k${i}`, async () => "x".repeat(100), { ttl: MIN }); }
    s.quota = 450; // can't fit one more without evicting
    t += 1000;
    assert.equal(await c.cachedGet("new", async () => "y".repeat(100), { ttl: MIN }), "y".repeat(100));
    assert.ok(s.getItem("nt:v1:new"), "new entry stored after eviction");
    assert.equal(s.getItem("nt:v1:k0"), null, "oldest evicted first");
    s.quota = 10; // nothing fits at all
    assert.equal(await c.cachedGet("huge", async () => "z".repeat(500), { ttl: MIN }), "z".repeat(500), "still returns data when it can't be stored");
  }
  // ── no storage at all (SSR / private mode): in-memory fallback ──
  {
    const c = mk(null); let calls = 0; const f = async () => ++calls;
    await c.cachedGet("k", f, { ttl: MIN }); await c.cachedGet("k", f, { ttl: MIN });
    assert.equal(calls, 1);
    const throwing: StorageLike = { getItem() { throw new Error("denied"); }, setItem() { throw new Error("denied"); }, removeItem() { throw new Error("denied"); }, key() { return null; }, length: 0 };
    assert.equal(await mk(throwing).cachedGet("k", async () => "ok", { ttl: MIN }), "ok", "blocked storage never breaks the app");
  }
  // ── invalidate by key / prefix, and clearAll only touches our keys ──
  {
    const s = new MemStorage(); s.setItem("unrelated", "keep"); const c = mk(s);
    await c.cachedGet("products?a=1", async () => 1, { ttl: MIN });
    await c.cachedGet("products?b=2", async () => 2, { ttl: MIN });
    await c.cachedGet("settings", async () => 3, { ttl: MIN });
    c.invalidate("products?a=1");
    assert.equal(c.peek("products?a=1"), undefined); assert.equal(c.peek("products?b=2"), 2);
    c.invalidatePrefix("products");
    assert.equal(c.peek("products?b=2"), undefined); assert.equal(c.peek("settings"), 3);
    c.clearAll();
    assert.equal(c.peek("settings"), undefined); assert.equal(s.getItem("unrelated"), "keep", "foreign keys untouched");
  }
  console.log("queryCache: all tests passed");
})().catch((e) => { console.error(e); process.exit(1); });
