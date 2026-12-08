"use client";
// The company this device works on, shown on every page: sync state, live updates, waiting
// changes and photos, and any record two people changed (the person chooses which to keep).
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, Building2, CheckCircle2, RefreshCw, X, Zap } from "lucide-react";
import { CompanyLogo } from "@/components/ares/company-logo";
import { Button } from "@/components/ui/button";
import { CompanyPicker } from "@/components/ares/company-gate";
import { adapter } from "@/lib/ares/adapter";
import { usePhotos } from "@/lib/ares/photos";
import { resolveConflict, syncNow, unsentCount, useWork } from "@/lib/ares/share";
import { useAuthStore } from "@/lib/auth-store";

function ago(t: number | null) {
  if (!t) return "not yet";
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return new Date(t).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
}

export function CompanyBar() {
  const router = useRouter();
  const { mode, audit, syncing, lastSync, lastError, live, conflicts } = useWork();
  const hasPass = useAuthStore((s) => !!s.consoleToken);
  usePhotos((s) => s.refs);                 // re-render when photo uploads progress
  const [, tick] = useState(0);
  const [picking, setPicking] = useState(false);
  useEffect(() => adapter.watch(() => tick((n) => n + 1)), []);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30000); return () => clearInterval(t); }, []);
  const unsent = mode === "audit" ? unsentCount() : 0;

  const sync = async () => {
    try {
      const r = await syncNow();
      if (r.problems.length) toast.warning(r.problems.join("\n"));
      else toast.success(`Up to date with the team · ${r.sent} sent, ${r.received} received`);
    } catch (e) { toast.error((e as Error).message); }
  };

  let status: React.ReactNode;
  if (mode === "quick") status = <span className="text-neutral-600">Quick check: stays on this device, not shared</span>;
  else if (!hasPass) status = <span className="text-amber-800">Sign in again to share your work (it is kept on this device)</span>;
  else if (syncing) status = <span className="flex items-center gap-1.5 text-neutral-700"><RefreshCw className="size-3.5 animate-spin" /> Syncing…</span>;
  else if (lastError) status = <span className="flex items-center gap-1.5 text-amber-800"><AlertTriangle className="size-3.5 shrink-0" /> {unsent ? `${unsent} waiting · ` : ""}{lastError}</span>;
  else if (unsent) status = <span className="flex items-center gap-1.5 text-amber-800"><AlertTriangle className="size-3.5" /> {unsent} change(s) waiting to send</span>;
  else status = <span className="flex items-center gap-1.5 text-green-800"><CheckCircle2 className="size-3.5" /> Shared with the team · {ago(lastSync)}</span>;

  return (
    <>
      <section className="flex flex-col gap-3 rounded-[20px] border border-black/[0.08] bg-white px-4 py-3 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {mode === "audit" && audit?.logo_file_id ? (
            <CompanyLogo fileId={audit.logo_file_id} size={40} />
          ) : (
            <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${mode === "quick" ? "bg-amber-600/15 text-amber-800" : "bg-[#0f2a1a] text-white"}`}>
              {mode === "quick" ? <Zap className="size-5" /> : <Building2 className="size-5" />}
            </span>
          )}
          <div className="min-w-0">
            <p className="flex items-center gap-2 truncate text-[15px] font-semibold">
              {mode === "quick" ? "Quick check" : audit?.site_name}
              {mode === "audit" && audit && <span className="font-mono text-xs font-normal text-neutral-600">{audit.industry_tag}</span>}
              {mode === "audit" && live && (
                <span className="flex items-center gap-1 rounded-full bg-green-700/10 px-2 py-0.5 text-[11px] font-semibold text-green-800" title="Teammates' changes appear here as they are saved">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-green-700" /> Live
                </span>
              )}
            </p>
            <div className="text-[13px]">{status}</div>
          </div>
        </div>
        <div className="flex gap-2">
          {mode === "audit" && !hasPass && <Button size="sm" onClick={() => router.push("/login")}>Sign in again</Button>}
          {mode === "audit" && hasPass && (
            <Button variant="secondary" size="sm" onClick={sync} disabled={syncing}>
              <RefreshCw className={syncing ? "animate-spin" : ""} /> Sync now
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={() => setPicking(true)}>Change company</Button>
        </div>
      </section>

      {conflicts.map((c) => (
        <section key={c.id} className="space-y-3 rounded-[20px] border border-amber-500/40 bg-amber-50 px-4 py-3">
          <p className="text-sm">
            <b>{c.label}</b> was changed here and by {c.theirBy || "a teammate"} at the same time. Which version should the team keep?
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => resolveConflict(c.id, "mine")}>Keep mine</Button>
            <Button size="sm" variant="secondary" onClick={() => resolveConflict(c.id, "theirs")}>Use {c.theirBy ? `${c.theirBy.split(" ")[0]}'s` : "theirs"}</Button>
          </div>
        </section>
      ))}

      {picking && (
        <div className="fixed inset-0 z-[120] flex items-start justify-center overflow-y-auto bg-[#0b4a22]/30 px-4 py-8" role="dialog" aria-modal="true">
          <div className="relative w-full max-w-xl rounded-[24px] bg-[#F5F5F5] p-5 shadow-xl">
            <button onClick={() => setPicking(false)} aria-label="Close" className="absolute right-3 top-3 grid h-10 w-10 place-items-center rounded-full hover:bg-[#0b4a22]/5">
              <X className="size-5" />
            </button>
            <CompanyPicker onDone={() => setPicking(false)} />
          </div>
        </div>
      )}
    </>
  );
}
