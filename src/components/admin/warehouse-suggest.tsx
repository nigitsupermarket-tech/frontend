// frontend/src/components/admin/warehouse-suggest.tsx
// "Start from a warehouse product" — shown only when ADDING a product. Warehouse products are never listed in the store;
// this just pre-fills the form (name, category, barcode, pack details…) and remembers which warehouse item it came from.
"use client";

import { useEffect, useRef, useState } from "react";
import { Search, Warehouse } from "lucide-react";
import { apiGet } from "@/lib/api";

export interface WarehouseSuggestion {
  id: string; name: string; sku: string; barcode?: string | null; image?: string | null; alreadyInStore: boolean;
  prefill: Record<string, any>;
}

export default function WarehouseSuggest({ onPick, picked, onClear }: { onPick: (s: WarehouseSuggestion) => void; picked?: string; onClear: () => void }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<WarehouseSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    if (!open) return;
    const my = ++seq.current;
    const t = setTimeout(async () => {
      try {
        const r: any = await apiGet<any>(`/warehouse-suggestions?q=${encodeURIComponent(q)}&limit=20`);
        if (my === seq.current) { setHits(r?.data ?? r ?? []); setFailed(false); }
      } catch { if (my === seq.current) setFailed(true); }
    }, 250);
    return () => clearTimeout(t);
  }, [q, open]);

  return (
    <div className="mb-5 rounded-xl border border-green-200 bg-green-50/60 p-4">
      <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-green-900"><Warehouse className="h-4 w-4" />Start from a warehouse product <span className="font-normal text-green-800">(optional)</span></div>
      {picked ? (
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="text-green-900">Filled in from <b>{picked}</b>. Set the price and stock below, then save.</span>
          <button type="button" onClick={onClear} className="rounded-lg border border-green-300 px-3 py-1 text-xs font-medium text-green-800 hover:bg-green-100">Remove link</button>
        </div>
      ) : (
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 180)}
            placeholder="Search the warehouse list by name, SKU or barcode…" className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-green-500" />
          {open && (
            <ul className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-lg border border-gray-200 bg-white shadow-lg">
              {failed && <li className="px-3 py-2 text-sm text-red-600">Could not load warehouse products. Try again.</li>}
              {!failed && !hits.length && <li className="px-3 py-2 text-sm text-gray-500">No warehouse products found.</li>}
              {hits.map((h) => (
                <li key={h.id}>
                  <button type="button" className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-gray-50"
                    onMouseDown={() => { onPick(h); setQ(""); setOpen(false); }}>
                    <span><span className="font-medium">{h.name}</span><span className="ml-2 text-xs text-gray-500">{h.sku}{h.barcode ? ` · ${h.barcode}` : ""}</span></span>
                    {h.alreadyInStore && <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">Already in store</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <p className="mt-2 text-xs text-green-800">Warehouse products never appear in the store or POS. Picking one only fills in the details and lets warehouse dispatches add stock to this product.</p>
    </div>
  );
}
