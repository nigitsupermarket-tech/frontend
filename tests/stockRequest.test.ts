import assert from "node:assert/strict";
import { evaluateAddStock, isStockErrorMessage, requestFromStockError } from "../src/lib/stockRequest";

// within stock → ok
assert.deepEqual(evaluateAddStock({ stockQuantity: 10, allowBackorder: false, inCartQty: 2, requestedQty: 3 }).ok, true);
// exactly the remaining stock → ok
assert.equal(evaluateAddStock({ stockQuantity: 5, allowBackorder: false, inCartQty: 2, requestedQty: 3 }).ok, true);
// exceeds → MORE_QUANTITY with remaining
let r = evaluateAddStock({ stockQuantity: 5, allowBackorder: false, inCartQty: 2, requestedQty: 4 });
assert.deepEqual(r, { ok: false, kind: "MORE_QUANTITY", available: 3, wanted: 6 });
// everything already in cart
r = evaluateAddStock({ stockQuantity: 5, allowBackorder: false, inCartQty: 5, requestedQty: 1 });
assert.deepEqual(r, { ok: false, kind: "MORE_QUANTITY", available: 0, wanted: 6 });
// zero stock → OUT_OF_STOCK
r = evaluateAddStock({ stockQuantity: 0, allowBackorder: false, inCartQty: 0, requestedQty: 1 });
assert.deepEqual(r, { ok: false, kind: "OUT_OF_STOCK", available: 0, wanted: 1 });
// backorder allowed → always ok
assert.equal(evaluateAddStock({ stockQuantity: 0, allowBackorder: true, inCartQty: 0, requestedQty: 9 }).ok, true);
// unknown stock → don't block (server decides)
assert.equal(evaluateAddStock({ stockQuantity: undefined, allowBackorder: false, inCartQty: 0, requestedQty: 9 }).ok, true);
// fractional (scalable) quantities, float noise tolerated
assert.equal(evaluateAddStock({ stockQuantity: 0.3, allowBackorder: false, inCartQty: 0.1, requestedQty: 0.2 }).ok, true);

// server wordings
for (const m of [
  "Indomie is out of stock",
  "Only 3 units of Rice available",
  "Only 2 kg of Beans available",
  "Only 4 item(s) available",
  "You already have all available stock of Rice in your cart",
  "Only 2 more units of Rice can be added",
  "Only 1 more unit of Rice can be added",
]) assert.equal(isStockErrorMessage(m), true, m);
for (const m of ["Network Error", "Minimum quantity is 1", "This product is currently unavailable", "", undefined as any])
  assert.equal(isStockErrorMessage(m), false, String(m));
// A quantity change (cart drawer, cart page, checkout) that the server refuses for stock becomes a request offer
assert.deepEqual(requestFromStockError("Only 5 of Rice available", { wanted: 8 }), { kind: "MORE_QUANTITY", available: 5, wanted: 8 }, "available is read from the message");
assert.deepEqual(requestFromStockError("Only 2.5 kg of Beans available", { wanted: 4 }), { kind: "MORE_QUANTITY", available: 2.5, wanted: 4 });
assert.deepEqual(requestFromStockError("Only 4 item(s) available", { wanted: 6, stockQuantity: 4 }), { kind: "MORE_QUANTITY", available: 4, wanted: 6 });
assert.deepEqual(requestFromStockError("Rice is out of stock", { wanted: 2 }), { kind: "OUT_OF_STOCK", available: 0, wanted: 2 });
assert.deepEqual(requestFromStockError("Only 0 of Rice available", { wanted: 1 }), { kind: "OUT_OF_STOCK", available: 0, wanted: 1 }, "zero left is out of stock");
assert.deepEqual(requestFromStockError("You already have all available stock of Rice in your cart", { wanted: 3, stockQuantity: 2 }), { kind: "MORE_QUANTITY", available: 2, wanted: 3 }, "falls back to the known stock");
assert.equal(requestFromStockError("Network Error", { wanted: 2 }), null, "a connection problem is not a stock problem");
assert.equal(requestFromStockError(undefined, { wanted: 2 }), null);
console.log("stockRequest: all tests passed");
