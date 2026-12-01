"use client";
// frontend/src/components/customer/product-request-modal.tsx
//
// Global "Request this product" modal. Mounted once per layout (next to the
// cart drawer) and opened via openProductRequest(). Posts to
// POST /product-requests. Everyone gives a WhatsApp/phone number (required); guests also a name; signed-in
// customers are identified server-side from their account.

import { useEffect, useState } from "react";
import { X, PackageSearch, Loader2, CheckCircle2 } from "lucide-react";
import { useProductRequestStore } from "@/store/productRequestStore";
import { useAuthStore } from "@/store/authStore";
import { apiPost, getApiError } from "@/lib/api";

export function ProductRequestModal() {
  const target = useProductRequestStore((s) => s.target);
  const close = useProductRequestStore((s) => s.close);
  const user = useAuthStore((s) => s.user);

  const [qty, setQty] = useState("1");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [website, setWebsite] = useState(""); // honeypot — humans never see it
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  // Reset the form each time it opens for a (new) product.
  useEffect(() => {
    if (!target) return;
    setQty(String(target.wanted && target.wanted > 0 ? target.wanted : 1));
    setName(user?.name ?? "");
    setPhone(user?.phone ?? "");
    setEmail(user?.email ?? "");
    setNote("");
    setWebsite("");
    setError(null);
    setDone(null);
    setBusy(false);
  }, [target, user]);

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [target, close]);

  if (!target) return null;

  const out = target.kind === "OUT_OF_STOCK";
  const unit = target.unit ? ` ${target.unit}` : "";
  const label = target.variationLabel
    ? `${target.productName} (${target.variationLabel})`
    : target.productName;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const q = Number(qty);
    if (!Number.isFinite(q) || q <= 0) return setError("Enter how many you need.");
    if (!user && !name.trim()) return setError("Please enter your name.");
    if (phone.replace(/\D/g, "").length < 7)
      return setError("Please enter a valid phone number (WhatsApp preferred).");
    setBusy(true);
    try {
      const res = await apiPost<{ message?: string }>("/product-requests", {
        productId: target.productId,
        variationId: target.variationId,
        requestedQty: q,
        phone: phone.trim(),
        ...(user ? {} : { name: name.trim(), email: email.trim() || undefined }),
        note: note.trim() || undefined,
        website,
      });
      setDone(res?.message || "Request sent. We'll get in touch when it's available.");
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setBusy(false);
    }
  };

  const field =
    "w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20";

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label="Request this product">
      <div className="absolute inset-0 bg-black/50" onClick={close} />
      <div className="relative w-full max-w-md rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl max-h-[92vh] overflow-y-auto">
        <button onClick={close} className="absolute right-3 top-3 rounded-full p-1.5 text-gray-500 hover:bg-gray-100" aria-label="Close">
          <X className="h-5 w-5" />
        </button>

        {done ? (
          <div className="py-6 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-green-600" />
            <h2 className="mt-3 font-display text-lg font-semibold text-gray-900">Request received</h2>
            <p className="mt-1 text-sm text-gray-600">{done}</p>
            <button onClick={close} className="mt-5 rounded-lg bg-brand-600 px-5 py-2 text-sm font-medium text-white hover:bg-brand-700">
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <div className="flex items-start gap-3 pr-8">
              <div className="rounded-xl bg-brand-50 p-2.5 text-brand-600"><PackageSearch className="h-6 w-6" /></div>
              <div>
                <h2 className="font-display text-lg font-semibold text-gray-900">
                  {out ? "Out of stock — request it" : "Need more than we have?"}
                </h2>
                <p className="mt-0.5 text-sm text-gray-600">
                  {out
                    ? <><strong>{label}</strong> is currently unavailable. Tell us how many you need and we'll let you know when it's back.</>
                    : <>We only have <strong>{target.available}{unit}</strong> of <strong>{label}</strong> available to you right now. Request the amount you need and we'll try to supply it.</>}
                </p>
              </div>
            </div>

            <label className="block text-sm">
              <span className="mb-1 block font-medium text-gray-700">Quantity needed{target.unit ? ` (${target.unit})` : ""}</span>
              <input className={field} type="number" inputMode="decimal" min="0" step="any" value={qty} onChange={(e) => setQty(e.target.value)} required />
            </label>

            {!user && (
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-gray-700">Your name <span className="text-red-500">*</span></span>
                <input className={field} value={name} onChange={(e) => setName(e.target.value)} maxLength={100} autoComplete="name" required />
              </label>
            )}
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-gray-700">WhatsApp / phone number <span className="text-red-500">*</span></span>
              <input className={field} type="tel" inputMode="tel" placeholder="e.g. 0803 123 4567" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" required />
              <span className="mt-1 block text-xs text-gray-500">We&apos;ll message you on WhatsApp when it&apos;s available — please use a WhatsApp number.</span>
            </label>
            {!user && (
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-gray-700">Email (optional)</span>
                <input className={field} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
              </label>
            )}

            <label className="block text-sm">
              <span className="mb-1 block font-medium text-gray-700">Note (optional)</span>
              <textarea className={field} rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
            </label>

            {/* Honeypot: hidden from people, bots fill it and are silently dropped. */}
            <div aria-hidden="true" style={{ position: "absolute", left: "-9999px", height: 0, overflow: "hidden" }}>
              <input tabIndex={-1} autoComplete="off" name="website" value={website} onChange={(e) => setWebsite(e.target.value)} />
            </div>

            {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

            <button type="submit" disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Send request
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
