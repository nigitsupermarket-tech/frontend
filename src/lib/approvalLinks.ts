// frontend/src/lib/approvalLinks.ts
//
// Pure presentation logic for the public email-approval page. No imports on
// purpose, so it is unit-testable with plain `tsx` (see
// frontend/tests/approvalLinks.test.ts).

export type ApprovalType = "STOCK" | "VOID" | "PRODUCT_DELETE" | "WAREHOUSE";
export type ApprovalDecision = "APPROVE" | "REJECT";

export interface LinkDetails {
  type: ApprovalType;
  request: {
    status: string;
    requestedBy: string;
    requestedByRole?: string | null;
    requestedAt: string;
    reason?: string | null;
    summary: Record<string, any>;
  };
}

export interface DetailRow {
  label: string;
  value: string;
}

export interface RequestDescription {
  heading: string;
  intro: string;
  rows: DetailRow[];
  /** Irreversible action → page asks for an extra "are you sure" step. */
  destructive: boolean;
  warning?: string;
  /** Line items (products, batches, variances) shown as a small table under the facts. */
  lines?: Record<string, unknown>[];
}

const naira = (n: unknown) => `₦${Number(n ?? 0).toLocaleString("en-NG")}`;

const formatWhen = (iso: string): string => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-NG", {
    timeZone: "Africa/Lagos",
    dateStyle: "medium",
    timeStyle: "short",
  });
};

const RELATED_LABELS: Array<[string, string]> = [
  ["orderItems", "Order line items"],
  ["posOrderItems", "POS order line items"],
  ["reviews", "Reviews"],
  ["cartItems", "Cart items"],
  ["wishlistItems", "Wishlist items"],
  ["inventoryLogs", "Inventory logs"],
  ["stockApprovals", "Stock approvals"],
  ["variations", "Variations"],
];

const WAREHOUSE_ACTIONS: Record<string, string> = {
  PO_SUBMIT: "purchase order",
  PO_RECEIVE: "goods receipt",
  TRANSFER: "stock transfer",
  ADJUSTMENT: "stock adjustment",
  STORE_INVOICE: "store invoice",
  RELOCATE: "shelf move",
  PRODUCT_SAVE: "product change",
  PRICE_SYNC: "price sync to the store",
  IMPORT: "import",
  DELETE_RECORD: "record deletion",
  PO_CANCEL: "purchase order cancellation",
  STOCKTAKE_ADJUST: "stocktake adjustment",
  REVERSAL: "movement reversal",
};

/** What approving really does, per action (the default is the stock-changing warning). */
const WAREHOUSE_WARNINGS: Record<string, string> = {
  PRICE_SYNC: "Approving changes the selling prices on the store for every product listed.",
  IMPORT: "Approving applies this import: opening stock and/or product records are created straight away.",
  PRODUCT_SAVE: "Approving creates or changes this product record. Prices and store stock are not touched.",
  DELETE_RECORD: "Approving deletes this set-up record. A copy is kept and it can be restored from Deleted Records.",
  RELOCATE: "Approving moves the stock to another shelf/line. Warehouse totals do not change.",
  PO_CANCEL: "Approving closes the purchase order. Anything already received stays in stock; the rest can no longer be received.",
  STOCKTAKE_ADJUST: "Approving changes warehouse stock to the counted quantities. Each change is recorded as a stocktake movement.",
  REVERSAL: "Approving records a reversing movement that undoes the original. The original stays on the record.",
};

export function describeRequest(d: LinkDetails): RequestDescription {
  const { request: r } = d;
  const s = r.summary ?? {};
  const who = r.requestedByRole ? `${r.requestedBy} (${r.requestedByRole})` : r.requestedBy;
  const common = (rows: DetailRow[]): DetailRow[] => [
    ...rows,
    { label: "Requested by", value: who },
    ...(r.reason ? [{ label: "Reason", value: r.reason }] : []),
    { label: "Requested", value: formatWhen(r.requestedAt) },
  ];

  if (d.type === "STOCK") {
    const cur = Number(s.currentQty ?? 0);
    const req = Number(s.requestedQty ?? 0);
    const diff = req - cur;
    return {
      heading: "Stock change request",
      intro: "A team member wants to change a product's stock quantity.",
      destructive: false,
      rows: common([
        { label: "Product", value: `${s.productName ?? "—"}${s.productSku ? ` (${s.productSku})` : ""}` },
        ...(s.variationLabel ? [{ label: "Variation", value: String(s.variationLabel) }] : []),
        { label: "Change", value: `${cur} → ${req} units (${diff > 0 ? "+" : ""}${diff})` },
        ...(s.source ? [{ label: "Source", value: String(s.source) }] : []),
      ]),
    };
  }

  if (d.type === "VOID") {
    return {
      heading: "Void order request",
      intro: "A team member wants to void a completed POS order.",
      destructive: false,
      warning: "Approving will void the order and restore its stock.",
      rows: common([
        { label: "Order", value: String(s.posOrderNumber ?? "—") },
        { label: "Order total", value: naira(s.orderTotal) },
      ]),
    };
  }

  if (d.type === "WAREHOUSE") {
    const kind = WAREHOUSE_ACTIONS[String(s.action)] ?? "request";
    return {
      heading: `Warehouse request: ${kind}`,
      intro: "A warehouse team member needs your approval before this takes effect.",
      destructive: false,
      warning: WAREHOUSE_WARNINGS[String(s.action)] ?? "Approving applies the change to warehouse and store stock straight away.",
      rows: common([
        { label: "Request", value: String(s.description ?? "—") },
        ...(((s.details as any)?.facts ?? []) as [string, string][]).map(([label, value]) => ({ label, value: String(value) })),
        ...(s.evidenceCount ? [{ label: "Evidence attached", value: `${s.evidenceCount} file(s) — open the Warehouse app to view` }] : []),
        ...(s.verifiedByName ? [{ label: "Checked by", value: `${s.verifiedByName}${s.verifyNote ? ` — ${s.verifyNote}` : ""}` }] : []),
        ...(s.failureReason ? [{ label: "Last attempt failed", value: String(s.failureReason) }] : []),
      ]),
      lines: ((s.details as any)?.lines ?? undefined) as Record<string, unknown>[] | undefined,
    };
  }

  const rel = (s.relatedRecords ?? {}) as Record<string, unknown>;
  const relatedRows = RELATED_LABELS.filter(([k]) => Number(rel[k]) > 0).map(
    ([k, label]) => ({ label, value: String(rel[k]) }),
  );
  return {
    heading: "Product delete request",
    intro: "A team member wants to permanently delete a product.",
    destructive: true,
    warning: "Approving permanently deletes this product. This cannot be undone.",
    rows: common([
      { label: "Product", value: `${s.productName ?? "—"}${s.productSku ? ` (${s.productSku})` : ""}` },
      ...relatedRows,
    ]),
  };
}

export function validateDecision(decision: ApprovalDecision, note: string): string | null {
  if (decision === "REJECT" && note.trim().length === 0) {
    return "Please give a reason for declining.";
  }
  return null;
}

export function outcomeCopy(
  type: ApprovalType,
  decision: ApprovalDecision,
): { title: string; body: string } {
  if (decision === "REJECT") {
    return {
      title: "Request declined",
      body: "The request has been declined and nothing was changed. The requester will see your note.",
    };
  }
  const body =
    type === "STOCK"
      ? "The stock change has been applied."
      : type === "VOID"
        ? "The order has been voided and its stock restored."
        : type === "WAREHOUSE"
          ? "The warehouse request has been approved and applied."
          : "The product has been permanently deleted.";
  return { title: "Request approved", body };
}

/** The API answers every unusable link with the same 404. */
export function isLinkInvalidError(err: unknown): boolean {
  return (err as any)?.response?.status === 404;
}
