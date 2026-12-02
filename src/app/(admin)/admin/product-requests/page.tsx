"use client";
// frontend/src/app/(admin)/admin/product-requests/page.tsx
//
// Queue of customer "request this product" submissions (out of stock / need
// more than available). Visible to ADMIN, MANAGER, STAFF, SALES — not the
// accountant. Contact is WhatsApp-first (phone is mandatory on every request).

import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { MessageCircle, Phone, Mail, PackageSearch, CheckCircle2, XCircle, RotateCcw, Loader2 } from "lucide-react";
import { apiGet, apiPatch, getApiError } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { useToast } from "@/store/uiStore";
import { PageLoader } from "@/components/shared/loading-spinner";

type Status = "PENDING" | "FULFILLED" | "DECLINED";

interface Req {
  id: string;
  productName: string;
  productSku?: string | null;
  variationLabel?: string | null;
  kind: "OUT_OF_STOCK" | "MORE_QUANTITY";
  requestedQty: number;
  availableQty: number;
  unit?: string | null;
  name: string;
  email?: string | null;
  phone?: string | null;
  note?: string | null;
  status: Status;
  handledByName?: string | null;
  handledAt?: string | null;
  adminNote?: string | null;
  createdAt: string;
}

const ALLOWED = ["ADMIN", "MANAGER", "STAFF", "SALES"];
const TABS: { key: Status; label: string }[] = [
  { key: "PENDING", label: "Pending" },
  { key: "FULFILLED", label: "Fulfilled" },
  { key: "DECLINED", label: "Declined" },
];

// Nigerian-friendly wa.me link: 0803… → 234803…; keeps already-international numbers.
function waLink(phone: string, text: string) {
  let d = phone.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  else if (d.startsWith("0")) d = "234" + d.slice(1);
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`;
}

export default function ProductRequestsPage() {
  const router = useRouter();
  const toastRaw = useToast();
  // useToast() returns a new function every render; keep it in a ref so it
  // can't retrigger the load effect (that caused an endless loading loop).
  const toastRef = useRef(toastRaw);
  toastRef.current = toastRaw;
  const toast = useCallback((m: string, v?: "success" | "error") => toastRef.current(m, v), []);
  const user = useAuthStore((s) => s.user);
  const allowed = !!user && ALLOWED.includes(user.role);

  const [status, setStatus] = useState<Status>("PENDING");
  const [rows, setRows] = useState<Req[]>([]);
  const [counts, setCounts] = useState<Record<Status, number>>({ PENDING: 0, FULFILLED: 0, DECLINED: 0 });
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  useEffect(() => {
    if (user && !allowed) router.replace("/admin/dashboard");
  }, [user, allowed, router]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiGet<any>("/product-requests", { status, limit: 50 });
      setRows(res.data.requests || []);
      setCounts(res.data.counts || { PENDING: 0, FULFILLED: 0, DECLINED: 0 });
    } catch (err) {
      toast(getApiError(err), "error");
    } finally {
      setLoading(false);
    }
  }, [status, toast]);

  useEffect(() => {
    if (allowed) load();
  }, [allowed, load]);

  const act = async (r: Req, next: Status) => {
    setBusyId(r.id);
    try {
      await apiPatch(`/product-requests/${r.id}`, { status: next, adminNote: notes[r.id]?.trim() || undefined });
      toast(next === "PENDING" ? "Request reopened" : `Marked ${next.toLowerCase()}`, "success");
      window.dispatchEvent(new Event("pending-counts:refresh")); // sidebar badge
      await load();
    } catch (err) {
      toast(getApiError(err), "error");
    } finally {
      setBusyId(null);
    }
  };

  if (!user || !allowed) return <PageLoader />;

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <div className="rounded-xl bg-brand-50 p-2.5 text-brand-600"><PackageSearch className="h-6 w-6" /></div>
        <div>
          <h1 className="font-display text-2xl font-bold text-gray-900">Product Requests</h1>
          <p className="text-sm text-gray-500">Customers asking for out-of-stock items or more than we have.</p>
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setStatus(t.key)}
            className={`whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
              status === t.key ? "bg-brand-600 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
            }`}
          >
            {t.label} <span className="opacity-80">({counts[t.key] ?? 0})</span>
          </button>
        ))}
      </div>

      {loading ? (
        <PageLoader />
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-300 p-10 text-center text-gray-500">
          No {status.toLowerCase()} requests.
        </div>
      ) : (
        <div className="space-y-3">
          {rows.map((r) => {
            const unit = r.unit ? ` ${r.unit}` : "";
            const title = r.variationLabel ? `${r.productName} (${r.variationLabel})` : r.productName;
            const msg = `Hello ${r.name}, this is regarding your request for ${r.requestedQty}${unit} of ${title}. `;
            return (
              <div key={r.id} className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-gray-900">{title}</p>
                    {r.productSku && <p className="text-xs text-gray-500">SKU {r.productSku}</p>}
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${r.kind === "OUT_OF_STOCK" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700"}`}>
                    {r.kind === "OUT_OF_STOCK" ? "Out of stock" : "Needs more"}
                  </span>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                  <span className="rounded-lg bg-brand-50 px-3 py-1.5 font-semibold text-brand-700">
                    Quantity requested: {r.requestedQty}{unit}
                  </span>
                  <span className="text-gray-600">Available at the time: <strong>{r.availableQty}{unit}</strong></span>
                </div>
                {r.note && <p className="mt-1 rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-700">“{r.note}”</p>}

                <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-medium text-gray-900">{r.name}</span>
                  {r.phone && (
                    <>
                      <a href={waLink(r.phone, msg)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-full bg-green-600 px-3 py-1 text-xs font-semibold text-white hover:bg-green-700">
                        <MessageCircle className="h-3.5 w-3.5" /> WhatsApp {r.phone}
                      </a>
                      <a href={`tel:${r.phone}`} className="inline-flex items-center gap-1 rounded-full border border-gray-300 px-3 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50">
                        <Phone className="h-3.5 w-3.5" /> Call
                      </a>
                    </>
                  )}
                  {r.email && (
                    <a href={`mailto:${r.email}`} className="inline-flex items-center gap-1 rounded-full border border-gray-300 px-3 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50">
                      <Mail className="h-3.5 w-3.5" /> Email
                    </a>
                  )}
                </div>

                <p className="mt-2 text-xs text-gray-400">
                  Requested {new Date(r.createdAt).toLocaleString()}
                  {r.status !== "PENDING" && r.handledByName ? ` · ${r.status.toLowerCase()} by ${r.handledByName}` : ""}
                </p>
                {r.status !== "PENDING" && r.adminNote && <p className="mt-1 text-sm text-gray-600">Note: {r.adminNote}</p>}

                <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                  <input
                    placeholder="Internal note (optional)"
                    maxLength={500}
                    value={notes[r.id] ?? ""}
                    onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))}
                    className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
                  />
                  <div className="flex gap-2">
                    {r.status === "PENDING" ? (
                      <>
                        <button disabled={busyId === r.id} onClick={() => act(r, "FULFILLED")} className="inline-flex items-center gap-1 rounded-lg bg-green-600 px-3 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-60">
                          {busyId === r.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Fulfilled
                        </button>
                        <button disabled={busyId === r.id} onClick={() => act(r, "DECLINED")} className="inline-flex items-center gap-1 rounded-lg border border-red-300 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-60">
                          <XCircle className="h-4 w-4" /> Decline
                        </button>
                      </>
                    ) : (
                      <button disabled={busyId === r.id} onClick={() => act(r, "PENDING")} className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60">
                        <RotateCcw className="h-4 w-4" /> Reopen
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
