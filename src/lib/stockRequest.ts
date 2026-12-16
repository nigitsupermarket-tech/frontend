// frontend/src/lib/stockRequest.ts
//
// Pure helpers deciding when the "request this product" flow should open.
// The server stays the authority on stock; this only lets the UI offer the
// request modal before (or instead of) a failed add-to-cart.

export type RequestKind = "OUT_OF_STOCK" | "MORE_QUANTITY";

export type StockCheck =
  | { ok: true }
  | { ok: false; kind: RequestKind; available: number; wanted: number };

const EPS = 1e-9;

export function evaluateAddStock(i: {
  stockQuantity?: number;
  allowBackorder?: boolean;
  inCartQty: number;
  requestedQty: number;
}): StockCheck {
  // Backorder products and products with unknown stock are never blocked here.
  if (i.allowBackorder || typeof i.stockQuantity !== "number") return { ok: true };
  const wanted = i.inCartQty + i.requestedQty;
  if (wanted <= i.stockQuantity + EPS) return { ok: true };
  if (i.stockQuantity <= 0) {
    return { ok: false, kind: "OUT_OF_STOCK", available: 0, wanted };
  }
  return {
    ok: false,
    kind: "MORE_QUANTITY",
    available: Math.max(0, i.stockQuantity - i.inCartQty),
    wanted,
  };
}

/** True when a cart API error message means "not enough stock". */
export function isStockErrorMessage(msg?: string): boolean {
  if (!msg) return false;
  const m = msg.toLowerCase();
  return (
    m.includes("out of stock") ||
    m.includes("already have all available stock") ||
    /^only .+ available$/.test(m) ||
    /^only .+ available\b/.test(m) ||
    /can be added$/.test(m)
  );
}

/**
 * When the server refuses a quantity CHANGE for stock reasons (cart drawer, cart page, checkout),
 * turn its message into what the request modal needs. Returns null for anything that isn't a stock refusal.
 */
export function requestFromStockError(
  msg: string | undefined,
  ctx: { wanted: number; stockQuantity?: number },
): { kind: RequestKind; available: number; wanted: number } | null {
  if (!isStockErrorMessage(msg)) return null;
  const m = String(msg).toLowerCase();
  const said = /^only ([\d.]+)\b/.exec(m);
  const available = said ? Number(said[1]) : typeof ctx.stockQuantity === "number" ? Math.max(0, ctx.stockQuantity) : 0;
  const out = m.includes("out of stock") || available <= 0;
  return { kind: out ? "OUT_OF_STOCK" : "MORE_QUANTITY", available: out ? 0 : available, wanted: ctx.wanted };
}
