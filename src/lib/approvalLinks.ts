// frontend/src/lib/approvalLinks.ts
//
// Pure presentation logic for the public email-approval page. No imports on
// purpose, so it is unit-testable with plain `tsx` (see
// frontend/tests/approvalLinks.test.ts).

export type ApprovalType = "STOCK" | "VOID" | "PRODUCT_DELETE";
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
        : "The product has been permanently deleted.";
  return { title: "Request approved", body };
}

/** The API answers every unusable link with the same 404. */
export function isLinkInvalidError(err: unknown): boolean {
  return (err as any)?.response?.status === 404;
}
