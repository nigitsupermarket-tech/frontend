// frontend/src/app/(auth)/approve/[token]/page.tsx
//
// PUBLIC page behind the emailed "Review & decide (no login)" button.
// The token in the URL is the credential. Opening the page only DISPLAYS the
// request (GET is read-only — email scanners open links automatically);
// nothing happens until the admin presses Approve or Decline (POST).
"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Loader2, CheckCircle, XCircle, ShieldAlert, AlertTriangle } from "lucide-react";
import { apiGet, apiPost, getApiError } from "@/lib/api";
import { useSettings } from "@/hooks/useSettings";
import {
  describeRequest,
  outcomeCopy,
  validateDecision,
  isLinkInvalidError,
  type ApprovalDecision,
  type LinkDetails,
} from "@/lib/approvalLinks";

type View =
  | { kind: "loading" }
  | { kind: "details"; details: LinkDetails }
  | { kind: "done"; details: LinkDetails; decision: ApprovalDecision }
  | { kind: "invalid" }
  | { kind: "error" };

export default function ApproveByLinkPage() {
  const { token } = useParams<{ token: string }>();
  const { settings } = useSettings();
  const [view, setView] = useState<View>({ kind: "loading" });
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState<ApprovalDecision | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let alive = true;
    apiGet<{ data: LinkDetails }>(`/approval-links/${token}`)
      .then((res) => alive && setView({ kind: "details", details: res.data }))
      .catch((err) => alive && setView({ kind: isLinkInvalidError(err) ? "invalid" : "error" }));
    return () => {
      alive = false;
    };
  }, [token]);

  const logo = (settings as any)?.logo as string | undefined;

  const decide = async (details: LinkDetails, decision: ApprovalDecision) => {
    const problem = validateDecision(decision, note);
    if (problem) {
      setFormError(problem);
      noteRef.current?.focus();
      return;
    }
    setFormError(null);
    setSubmitting(decision);
    try {
      await apiPost(`/approval-links/${token}/decision`, { decision, note: note.trim() || undefined });
      setView({ kind: "done", details, decision });
    } catch (err) {
      if (isLinkInvalidError(err)) {
        setView({ kind: "invalid" });
      } else {
        // The backend releases the link when the action itself fails, so the
        // admin can read the reason and try again.
        setFormError(getApiError(err) || "Something went wrong. Nothing was changed — please try again.");
        setConfirming(false);
      }
    } finally {
      setSubmitting(null);
    }
  };

  const card = "w-full max-w-lg bg-white rounded-2xl border border-gray-100 shadow-sm p-6 sm:p-8";

  if (view.kind === "loading") {
    return (
      <div className="text-center py-8" role="status">
        <Loader2 className="w-10 h-10 animate-spin text-brand-600 mx-auto mb-4" />
        <p className="text-gray-500 text-sm">Loading request…</p>
      </div>
    );
  }

  if (view.kind === "invalid") {
    return (
      <div className="text-center">
        <div className="w-16 h-16 rounded-full bg-red-50 flex items-center justify-center mx-auto mb-4">
          <XCircle className="w-8 h-8 text-red-500" />
        </div>
        <h1 className="font-display text-2xl font-bold text-gray-900">This link is no longer valid</h1>
        <p className="mt-3 text-sm text-gray-500 max-w-sm mx-auto leading-relaxed">
          It may already have been used, the request may have been handled elsewhere, or email
          approvals may be switched off. You can still review requests after signing in.
        </p>
        <Link
          href="/login"
          className="mt-6 inline-flex px-6 py-2.5 bg-brand-600 text-white rounded-xl text-sm font-semibold hover:bg-brand-700 transition-colors"
        >
          Sign in
        </Link>
      </div>
    );
  }

  if (view.kind === "error") {
    return (
      <div className="text-center">
        <div className="w-16 h-16 rounded-full bg-amber-50 flex items-center justify-center mx-auto mb-4">
          <ShieldAlert className="w-8 h-8 text-amber-500" />
        </div>
        <h1 className="font-display text-2xl font-bold text-gray-900">Couldn't load this request</h1>
        <p className="mt-3 text-sm text-gray-500">
          Check your connection and reload this page. Your link has not been used.
        </p>
        <button
          onClick={() => window.location.reload()}
          className="mt-6 inline-flex px-6 py-2.5 bg-brand-600 text-white rounded-xl text-sm font-semibold hover:bg-brand-700 transition-colors"
        >
          Reload
        </button>
      </div>
    );
  }

  if (view.kind === "done") {
    const out = outcomeCopy(view.details.type, view.decision);
    const approved = view.decision === "APPROVE";
    return (
      <div className="text-center">
        <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 ${approved ? "bg-green-50" : "bg-gray-100"}`}>
          {approved ? <CheckCircle className="w-8 h-8 text-green-500" /> : <XCircle className="w-8 h-8 text-gray-500" />}
        </div>
        <h1 className="font-display text-2xl font-bold text-gray-900">{out.title}</h1>
        <p className="mt-3 text-sm text-gray-500 max-w-sm mx-auto">{out.body}</p>
        <p className="mt-4 text-xs text-gray-400">This link has now been used and can't be opened again. You can close this tab.</p>
      </div>
    );
  }

  // ── details ────────────────────────────────────────────────────────────────
  const { details } = view;
  const d = describeRequest(details);
  const busy = submitting !== null;

  return (
    <div className={card}>
      {logo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logo} alt={(settings as any)?.siteName || "Logo"} className="h-10 mx-auto mb-5 object-contain" />
      )}
      <h1 className="font-display text-2xl font-bold text-gray-900 text-center">{d.heading}</h1>
      <p className="mt-2 text-sm text-gray-500 text-center">{d.intro}</p>

      <dl className="mt-6 divide-y divide-gray-100 rounded-xl border border-gray-100 bg-gray-50/60">
        {d.rows.map((r) => (
          <div key={r.label} className="flex justify-between gap-4 px-4 py-3 text-sm">
            <dt className="text-gray-500 shrink-0">{r.label}</dt>
            <dd className="font-medium text-gray-900 text-right break-words">{r.value}</dd>
          </div>
        ))}
      </dl>

      {d.lines && d.lines.length > 0 && (
        <div className="mt-4 overflow-x-auto rounded-xl border border-gray-100">
          <table className="w-full text-xs">
            <thead className="bg-gray-50 text-gray-500">
              <tr>{Object.keys(d.lines[0]).map((h) => <th key={h} className="px-3 py-2 text-left font-medium capitalize">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {d.lines.slice(0, 40).map((l, i) => (
                <tr key={i}>{Object.values(l).map((v, j) => <td key={j} className="px-3 py-2 text-gray-800">{v == null ? "—" : String(v)}</td>)}</tr>
              ))}
            </tbody>
          </table>
          {d.lines.length > 40 && <p className="px-3 py-2 text-xs text-gray-500">…and {d.lines.length - 40} more lines.</p>}
        </div>
      )}

      {d.warning && (
        <div className={`mt-4 flex gap-2 rounded-xl px-4 py-3 text-sm ${d.destructive ? "bg-red-50 text-red-700 border border-red-100" : "bg-amber-50 text-amber-800 border border-amber-100"}`}>
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <p>{d.warning}</p>
        </div>
      )}

      <div className="mt-6">
        <label htmlFor="note" className="block text-sm font-medium text-gray-700 mb-1.5">
          Note <span className="text-gray-400 font-normal">(optional to approve, required to decline)</span>
        </label>
        <textarea
          id="note"
          ref={noteRef}
          rows={3}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            if (formError) setFormError(null);
          }}
          disabled={busy}
          placeholder="Add a note for the requester…"
          className="w-full px-4 py-3 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-brand-500 transition-colors disabled:bg-gray-50"
        />
        {formError && (
          <p role="alert" className="mt-2 text-sm text-red-600">
            {formError}
          </p>
        )}
      </div>

      {confirming ? (
        <div className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4">
          <p className="text-sm font-semibold text-red-700">Permanently delete this product?</p>
          <p className="mt-1 text-xs text-red-600">This can't be undone.</p>
          <div className="mt-3 flex gap-3">
            <button
              onClick={() => decide(details, "APPROVE")}
              disabled={busy}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-red-600 text-white rounded-xl text-sm font-semibold hover:bg-red-700 disabled:opacity-60 transition-colors"
            >
              {submitting === "APPROVE" && <Loader2 className="w-4 h-4 animate-spin" />}
              Yes, delete it
            </button>
            <button
              onClick={() => setConfirming(false)}
              disabled={busy}
              className="flex-1 px-4 py-2.5 border border-gray-200 text-gray-700 rounded-xl text-sm font-semibold hover:bg-white disabled:opacity-60 transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-5 flex flex-col-reverse sm:flex-row gap-3">
          <button
            onClick={() => decide(details, "REJECT")}
            disabled={busy}
            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 border border-red-200 text-red-600 rounded-xl text-sm font-semibold hover:bg-red-50 disabled:opacity-60 transition-colors"
          >
            {submitting === "REJECT" && <Loader2 className="w-4 h-4 animate-spin" />}
            Decline
          </button>
          <button
            onClick={() => (d.destructive ? setConfirming(true) : decide(details, "APPROVE"))}
            disabled={busy}
            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 bg-brand-600 text-white rounded-xl text-sm font-semibold hover:bg-brand-700 disabled:opacity-60 transition-colors"
          >
            {submitting === "APPROVE" && <Loader2 className="w-4 h-4 animate-spin" />}
            Approve
          </button>
        </div>
      )}

      <p className="mt-5 text-center text-xs text-gray-400">
        This personal link works once. Your decision is recorded under your admin account.
      </p>
    </div>
  );
}
