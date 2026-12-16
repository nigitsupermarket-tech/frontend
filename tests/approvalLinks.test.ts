// Run (from backend/): npx tsx ../frontend/tests/approvalLinks.test.ts
import assert from "node:assert/strict";
import {
  describeRequest,
  validateDecision,
  outcomeCopy,
  isLinkInvalidError,
  type LinkDetails,
} from "../src/lib/approvalLinks";

const base = { status: "PENDING", requestedBy: "Precious", requestedAt: "2026-12-01T10:00:00.000Z", reason: "recount" };
const row = (d: ReturnType<typeof describeRequest>, label: string) => d.rows.find((r) => r.label === label)?.value;

// ── stock ──
{
  const d = describeRequest({ type: "STOCK", request: { ...base, summary: { productName: "Milo 400g", productSku: "MLO-1", variationLabel: null, currentQty: 5, requestedQty: 9, source: "INVENTORY" } } } as LinkDetails);
  assert.match(d.heading, /stock/i);
  assert.equal(row(d, "Product"), "Milo 400g (MLO-1)");
  assert.equal(row(d, "Change"), "5 → 9 units (+4)");
  assert.equal(row(d, "Requested by"), "Precious");
  assert.equal(row(d, "Reason"), "recount");
  assert.ok(row(d, "Requested"), "has a requested-at row");
  assert.equal(d.destructive, false);
  // negative change + variation
  const n = describeRequest({ type: "STOCK", request: { ...base, summary: { productName: "Rice", productSku: "R", variationLabel: "50kg", currentQty: 10, requestedQty: 4, source: "POS" } } } as LinkDetails);
  assert.equal(row(n, "Change"), "10 → 4 units (-6)");
  assert.equal(row(n, "Variation"), "50kg");
}
// ── void ──
{
  const d = describeRequest({ type: "VOID", request: { ...base, requestedByRole: "STAFF", summary: { posOrderNumber: "POS-77", orderTotal: 12500 } } } as LinkDetails);
  assert.match(d.heading, /void/i);
  assert.equal(row(d, "Order"), "POS-77");
  assert.match(row(d, "Order total")!, /12,500/);
  assert.equal(row(d, "Requested by"), "Precious (STAFF)");
  assert.match(d.warning!, /void/i);
  assert.equal(d.destructive, false);
}
// ── product delete: destructive, shows only non-zero related records ──
{
  const d = describeRequest({ type: "PRODUCT_DELETE", request: { ...base, summary: { productName: "Milo", productSku: "M", relatedRecords: { reviews: 0, orderItems: 3, posOrderItems: 0, cartItems: 1, wishlistItems: 0, inventoryLogs: 0, stockApprovals: 0, variations: 0, hasOrderHistory: true } } } } as LinkDetails);
  assert.equal(d.destructive, true, "delete needs the extra confirm step");
  assert.match(d.warning!, /permanent/i);
  assert.equal(row(d, "Order line items"), "3");
  assert.equal(row(d, "Cart items"), "1");
  assert.equal(row(d, "Reviews"), undefined, "zero counts hidden");
  // missing relatedRecords must not crash
  describeRequest({ type: "PRODUCT_DELETE", request: { ...base, summary: { productName: "X", productSku: "Y" } } } as LinkDetails);
}
// ── missing/odd data never throws ──
describeRequest({ type: "STOCK", request: { ...base, reason: null, summary: {} } } as LinkDetails);

// ── decision validation ──
assert.equal(validateDecision("APPROVE", ""), null);
assert.equal(validateDecision("REJECT", "   "), "Please give a reason for declining.");
assert.equal(validateDecision("REJECT", "wrong item"), null);

// ── outcome copy ──
assert.match(outcomeCopy("STOCK", "APPROVE").title, /approved/i);
assert.match(outcomeCopy("STOCK", "REJECT").title, /declined/i);
assert.match(outcomeCopy("PRODUCT_DELETE", "APPROVE").body, /deleted/i);
assert.match(outcomeCopy("VOID", "APPROVE").body, /voided/i);

// ── error classification: only a 404 means "link no longer valid" ──
assert.equal(isLinkInvalidError({ response: { status: 404 } }), true);
assert.equal(isLinkInvalidError({ response: { status: 500 } }), false);
assert.equal(isLinkInvalidError(new Error("network")), false);
assert.equal(isLinkInvalidError(null), false);

console.log("approvalLinks (ui logic): all tests passed");

// ── WAREHOUSE requests (PO / receipt / transfer / adjustment / store invoice) ──
{
  const base = { type: "WAREHOUSE" as const, request: { status: "PENDING", requestedBy: "Precious", requestedByRole: "WAREHOUSE", requestedAt: "2026-12-02T09:00:00Z", reason: null, summary: { action: "STORE_INVOICE", description: "Dispatch invoice WINV-1: 2 line(s), ₦75,000 from Central to Supermarket" } } };
  const d = describeRequest(base as any);
  assert.equal(d.heading, "Warehouse request: store invoice");
  assert.ok(d.rows.some((r) => r.label === "Request" && r.value.includes("WINV-1")));
  assert.ok(d.rows.some((r) => r.label === "Requested by" && r.value === "Precious (WAREHOUSE)"));
  assert.equal(d.destructive, false);
  assert.match(d.warning ?? "", /stock/i);
  assert.equal(describeRequest({ ...base, request: { ...base.request, summary: { action: "PO_SUBMIT", description: "Approve PO-1" } } } as any).heading, "Warehouse request: purchase order");
  assert.equal(describeRequest({ ...base, request: { ...base.request, summary: { action: "PO_RECEIVE", description: "x" } } } as any).heading, "Warehouse request: goods receipt");
  assert.match(outcomeCopy("WAREHOUSE", "APPROVE").body, /applied/i);
  assert.match(outcomeCopy("WAREHOUSE", "REJECT").body, /declined|nothing was changed/i);
  // newer warehouse actions read plainly, and each warns about what approving really does
  const act = (action: string) => describeRequest({ ...base, request: { ...base.request, summary: { action, description: "x" } } } as any);
  assert.equal(act("PRICE_SYNC").heading, "Warehouse request: price sync to the store");
  assert.match(act("PRICE_SYNC").warning ?? "", /selling prices/i);
  assert.equal(act("IMPORT").heading, "Warehouse request: import");
  assert.match(act("IMPORT").warning ?? "", /import/i);
  assert.equal(act("PRODUCT_SAVE").heading, "Warehouse request: product change");
  assert.equal(act("RELOCATE").heading, "Warehouse request: shelf move");
  assert.match(act("RELOCATE").warning ?? "", /shelf|total/i);
  assert.match(act("STORE_INVOICE").warning ?? "", /stock/i, "existing warning is unchanged");
  console.log("approvalLinks WAREHOUSE: ok");
}
