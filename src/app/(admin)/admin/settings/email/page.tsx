"use client";

import { useState, useEffect } from "react";
import { Save, Loader2, Send } from "lucide-react";
import { apiGet, apiPut, apiPost, getApiError } from "@/lib/api";
import { useToast } from "@/store/uiStore";
import { PageLoader } from "@/components/shared/loading-spinner";

/** One email setting for the store, the warehouse and the restaurant. Resend is the default provider. */
export default function AdminEmailSettingsPage() {
  const [info, setInfo] = useState<any>(null);
  const [form, setForm] = useState<any>({});
  const [apiKey, setApiKey] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testEmail, setTestEmail] = useState("");
  const [sending, setSending] = useState(false);
  const toast = useToast();

  const load = () =>
    apiGet<any>("/email-settings")
      .then((res) => { setInfo(res.data); setForm(res.data); })
      .catch((e) => toast(getApiError(e), "error"))
      .finally(() => setIsLoading(false));
  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  const save = async (extra: Record<string, unknown> = {}) => {
    setSaving(true);
    try {
      await apiPut("/email-settings", {
        provider: form.chosen ?? "RESEND", fromName: form.fromName, fromEmail: form.fromEmail,
        ...(apiKey ? { resendApiKey: apiKey } : {}), ...extra,
      });
      setApiKey(""); toast("Email settings saved", "success"); await load();
    } catch (err) { toast(getApiError(err), "error"); } finally { setSaving(false); }
  };

  const sendTest = async () => {
    if (!testEmail) return;
    setSending(true);
    try {
      const r = await apiPost<any>("/email-settings/test", { to: testEmail });
      toast(`Test email sent to ${r.data.to} using ${r.data.provider === "RESEND" ? "Resend" : "SMTP"}`, "success");
    } catch (err) { toast(getApiError(err), "error"); } finally { setSending(false); }
  };

  const inputCls = "w-full px-4 py-3 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-brand-500 transition-colors";
  const label = "block text-sm font-medium text-gray-700 mb-1.5";
  if (isLoading) return <PageLoader />;
  if (!info) return <div className="p-6 text-sm text-red-600">Email settings could not be loaded. Only an admin can open this page.</div>;

  return (
    <div className="p-6 max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-bold text-gray-900">Email Settings</h1>
        <p className="mt-1 text-sm text-gray-500">One setting shared by the store, the warehouse and the restaurant. Create an API key at resend.com, verify your sending domain, then paste the key below.</p>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-gray-900">Provider</h2>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${info.hasKey || info.provider === "SMTP" ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800"}`}>
            Sending with {info.provider === "RESEND" ? "Resend" : "SMTP"}{info.provider === "RESEND" && !info.hasKey ? " · key needed" : ""}
          </span>
        </div>
        <div>
          <label className={label}>Send emails with</label>
          <select value={form.chosen ?? "RESEND"} onChange={(e) => setForm({ ...form, chosen: e.target.value })} className={inputCls}>
            <option value="RESEND">Resend (default)</option>
            <option value="SMTP">SMTP (the server&apos;s SMTP_* settings)</option>
          </select>
        </div>
        <div>
          <label className={label}>Resend API key</label>
          <input type="password" autoComplete="off" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={info.keyHint ?? "re_…"} className={inputCls} />
          <p className="mt-1 text-xs text-gray-500">
            {info.keyHint ? `Saved: ${info.keyHint} (from ${info.keyFrom}). Leave empty to keep it.` : "Starts with re_. It is stored on the server and never shown again."}
          </p>
        </div>
        <p className="text-xs text-gray-500">If Resend is chosen but has no key and the server has SMTP configured, emails keep going out through SMTP so nothing stops.</p>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 p-6 space-y-4">
        <h2 className="font-semibold text-gray-900">Sender Details</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className={label}>From Name</label>
            <input value={form.fromName || ""} onChange={(e) => setForm({ ...form, fromName: e.target.value })} placeholder="Nigittriple Industry" className={inputCls} />
          </div>
          <div>
            <label className={label}>From Email</label>
            <input type="email" value={form.fromEmail || ""} onChange={(e) => setForm({ ...form, fromEmail: e.target.value })} placeholder="hello@yourdomain.com" className={inputCls} />
            <p className="mt-1 text-xs text-gray-500">Must be on a domain verified in Resend.</p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={saving} onClick={() => save()} className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-6 py-3 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Save settings
        </button>
        {info.keyFrom === "settings" && (
          <button type="button" onClick={() => { if (confirm("Remove the saved key?")) save({ clearKey: true }); }} className="rounded-xl border border-gray-200 px-4 py-3 text-sm font-semibold text-gray-600 hover:bg-gray-50">Remove saved key</button>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 p-6">
        <h2 className="font-semibold text-gray-900 mb-3">Send a test email</h2>
        <div className="flex gap-3">
          <input type="email" value={testEmail} onChange={(e) => setTestEmail(e.target.value)} placeholder="you@example.com" className={inputCls} />
          <button type="button" onClick={sendTest} disabled={sending || !testEmail} className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-gray-200 px-5 py-3 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50">
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}Send test
          </button>
        </div>
        <p className="mt-2 text-xs text-gray-500">Save first, then test: the test uses the saved settings.</p>
      </div>
    </div>
  );
}
