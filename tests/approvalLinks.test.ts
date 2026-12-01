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
