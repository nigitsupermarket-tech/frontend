import assert from "node:assert/strict";
import { evaluateAddStock, isStockErrorMessage } from "../src/lib/stockRequest";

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
console.log("stockRequest: all tests passed");
