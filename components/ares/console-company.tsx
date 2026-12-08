"use client";
// "Company in ARES Console": the company as registered when the audit was started (Audits > New
// audit). The company form below is filled from it automatically when the company is opened; this
// card shows where the details come from and fetches them again on request. Corrections are made in
// ARES Console (audit page > Edit details), so every app shows the same company.
import { useState } from "react";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { loadConsoleProfile, useWork } from "@/lib/ares/share";
import { CompanyLogo } from "@/components/ares/company-logo";

export function ConsoleCompany() {
  const mode = useWork((s) => s.mode);
  const p = useWork((s) => s.consoleProfile);
  const [busy, setBusy] = useState(false);
  if (mode !== "audit") return null;

  const refresh = async () => {
    setBusy(true);
    try { await loadConsoleProfile(); toast.success("Company details fetched from ARES Console."); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };
  const rows: [string, string][] = p ? [
    ["Plant", p.plant_name], ["Plant type", p.plant_type_name], ["Type of work", p.work_type_name], ["Financial year", p.fy],
    ["District, state", [p.district, p.state].filter(Boolean).join(", ")], ["Pincode", p.pincode],
    ["Contract demand", p.contract_demand_kva != null ? `${p.contract_demand_kva} kVA` : ""], ["MSME (Udyam) number", p.msme_no],
  ] : [];

  return (
    <div className="space-y-3 rounded-[20px] bg-white p-5 ring-1 ring-black/[0.06] md:col-span-2">
      <div className="flex items-center gap-3">
        <CompanyLogo fileId={p?.logo_file_id} size={48} />
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-semibold text-neutral-500">Company in ARES Console</p>
          <p className="truncate text-lg font-semibold tracking-[-0.02em] text-black">{p?.company_name || "Not fetched yet"}</p>
          {p && <p className="text-xs text-neutral-500">{p.industry_tag} · {p.audit_id}</p>}
        </div>
        <Button type="button" variant="secondary" onClick={refresh} disabled={busy} className="gap-2">
          <RefreshCw className={`size-4 ${busy ? "animate-spin" : ""}`} /> {busy ? "Fetching…" : "Fetch again"}
        </Button>
      </div>
      {p && (
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 border-b border-black/[0.05] py-1.5">
              <dt className="text-neutral-500">{k}</dt><dd className="text-right font-medium text-black">{v || "—"}</dd>
            </div>
          ))}
        </dl>
      )}
      <p className="text-xs text-neutral-500">
        The form below is filled from these details. To correct the company, plant, address or logo, use ARES Console: the audit page, Edit details.
      </p>
    </div>
  );
}
