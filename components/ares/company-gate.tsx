"use client";
import { asset } from "@/lib/ares/base-path";
// "Which company?" — asked once after sign-in (ARES Console docs/DATA_SHARING.md (ARES Console docs) §3).
// Until the person picks an audit, starts a new company or chooses a quick check, the app shows
// this screen instead of its pages. While an audit is chosen, this also keeps the data in step
// with the team: a sync a few seconds after every change, the moment ARES Console says a teammate
// changed something (live updates), when the connection comes back, and every five minutes.
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Building2, Plus, Zap, RefreshCw, ChevronRight, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAppStore } from "@/lib/store";
import { useAuthStore } from "@/lib/auth-store";
import { ares, syncNow, switchToAudit, startQuickCheck, looseLocalWork, unsentCount, watchDeletions, loadConsoleProfile, useWork, type Audit, type AuditOptions } from "@/lib/ares/share";
import { APP } from "@/lib/ares/app";
import { CompanyLogo } from "@/components/ares/company-logo";
import { adapter } from "@/lib/ares/adapter";
import { listen } from "@/lib/ares/live";

const SYNC_AFTER_CHANGE_MS = 4000;
const SYNC_EVERY_MS = 5 * 60 * 1000; // live updates do the rest

export function CompanyGate({ children }: { children: React.ReactNode }) {
  const mode = useWork((s) => s.mode);
  const auditId = useWork((s) => s.audit?.id);
  // Opened from ARES Console for a company: if this app is on another company (or a quick check), it
  // switches first, so one company's data never shows, or gets saved, while working on another.
  const [consoleChoice, setConsoleChoice] = useState<string | null>(() => {
    try { return sessionStorage.getItem("ares-audit"); } catch { return null; }
  });
  // Once on that company the choice is spent, so switching later from the company bar is not undone.
  useEffect(() => {
    if (!consoleChoice || auditId !== consoleChoice) return;
    try { sessionStorage.removeItem("ares-audit"); } catch { /* ignore */ }
    setConsoleChoice(null);
  }, [consoleChoice, auditId]);
  const [hydrated, setHydrated] = useState(false);

  // Both stores must be read back from the phone before deciding anything.
  useEffect(() => {
    const done = () => setHydrated(useAppStore.persist.hasHydrated() && useWork.persist.hasHydrated());
    done();
    const a = useAppStore.persist.onFinishHydration(done);
    const b = useWork.persist.onFinishHydration(done);
    return () => { a(); b(); };
  }, []);

  const guard = usePersonGuard(hydrated);
  useAutoSync(hydrated && mode === "audit" && guard.state === "ok");

  if (!hydrated || guard.state === "checking") return null;
  if (guard.state !== "ok") return <NotYourCompany unsent={guard.state === "unsent"} retry={guard.retry} />;
  if (!mode) return <CompanyPicker />;
  if (consoleChoice && auditId !== consoleChoice) {
    return <CompanyPicker autoChoose onDone={() => setConsoleChoice(null)} />;
  }
  // Keyed by the company: on a switch every page starts afresh, so a form left open on the last
  // company (a motor being edited, say) can never be saved into the new one.
  return <Fragment key={auditId ?? mode}>{children}</Fragment>;
}

// ---------- a different person on this phone ----------
// The company left open on a phone belongs to the people on that company. When somebody else signs
// in, ARES Console is asked whether they are on it: if not, the company is closed here before any of
// it shows. Work of the last person that has not reached the Console is never thrown away: the
// phone then says so and waits for that person (or a connection) instead.
const LAST_PERSON = `${APP.storePrefix}-last-person`;
type Guard = "checking" | "ok" | "unsent" | "offline";
// Each person's companies as ARES Console last listed them, kept on the phone: two team-mates on the
// same company can then hand a phone over with no signal.
const companiesKey = (person: string) => `${APP.storePrefix}-companies-${person}`;
function rememberCompanies(list: Audit[]) {
  const person = useAuthStore.getState().userId;
  try { if (person) localStorage.setItem(companiesKey(person), JSON.stringify(list.map((a) => a.id))); } catch { /* ignore */ }
}
function knownCompanies(person: string): string[] | null {
  try { const v = localStorage.getItem(companiesKey(person)); return v ? (JSON.parse(v) as string[]) : null; } catch { return null; }
}

function usePersonGuard(ready: boolean) {
  const person = useAuthStore((s) => s.userId);
  const [state, setState] = useState<Guard>("checking");
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!ready) return;
    let last: string | null = null;
    try { last = localStorage.getItem(LAST_PERSON); } catch { /* storage blocked: nothing to compare */ }
    const remember = () => { try { if (person) localStorage.setItem(LAST_PERSON, person); } catch { /* ignore */ } setState("ok"); };
    const w = useWork.getState();
    if (!person || !last || last === person || w.mode !== "audit" || !w.audit) { remember(); return; }
    let gone = false;
    setState("checking");
    const decide = (ids: string[]) => {
      if (ids.includes(w.audit!.id)) return remember();
      if (unsentCount() > 0) return setState("unsent");
      try { adapter.reset(); } catch { /* nothing kept */ }
      useWork.getState().clear();
      remember();
    };
    ares.audits().then((list) => {
      if (gone) return;
      rememberCompanies(list);
      decide(list.map((a) => a.id));
    }).catch(() => {
      if (gone) return;
      const known = knownCompanies(person);   // no signal: go by what the Console last said
      if (known) decide(known); else setState("offline");
    });
    return () => { gone = true; };
  }, [ready, person, turn]);
  return { state, retry: () => setTurn((n) => n + 1) };
}

function NotYourCompany({ unsent, retry }: { unsent: boolean; retry: () => void }) {
  const logout = useAuthStore((s) => s.logout);
  return (
    <main className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center gap-4 px-5 py-10">
      <h1 className="text-xl font-bold text-neutral-900">{unsent ? "This phone holds work that is not sent yet" : "Connect to continue"}</h1>
      <p className="text-sm leading-relaxed text-neutral-700">
        {unsent
          ? "The last person on this phone has readings for a company you are not on, and they have not reached ARES Console yet. Ask them to sign in here and sync, so nothing is lost. After that you can sign in."
          : "Somebody else used this app on this phone last. ARES Console has to confirm which companies you are on before their company is shown. Connect to the internet and try again."}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={retry}><RefreshCw className="size-4" /> Try again</Button>
        <Button variant="secondary" onClick={() => logout()}>Sign out</Button>
      </div>
    </main>
  );
}

// ---------- background sync ----------
function useAutoSync(on: boolean) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const run = useCallback(() => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    syncNow().catch(() => { /* the error is shown in the company bar; work stays on the device */ });
  }, []);

  useEffect(() => {
    if (!on) return;
    run();
    // The company as registered in ARES Console fills this app's company form (once per start).
    loadConsoleProfile().catch(() => { /* offline: the details kept on the phone are shown */ });
    const later = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(run, SYNC_AFTER_CHANGE_MS);
    };
    const unsub = adapter.watch(later);
    const stopDeletions = watchDeletions(); // only the person's own deletions are shared
    // A teammate (or the office) changed this company's data: fetch it now.
    const stopLive = listen(
      () => useAuthStore.getState().consoleToken,
      (c) => { if (c.audit_id === useWork.getState().audit?.id) run(); },
      (live) => useWork.setState({ live }),
    );
    const every = setInterval(run, SYNC_EVERY_MS);
    window.addEventListener("online", run);
    return () => {
      unsub();
      stopDeletions();
      stopLive();
      clearInterval(every);
      window.removeEventListener("online", run);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [on, run]);
}

// ---------- the picker ----------
type View = "list" | "new";

export function CompanyPicker({ onDone, autoChoose = false }: { onDone?: () => void; autoChoose?: boolean }) {
  const hasToken = useAuthStore((s) => !!s.consoleToken);
  const [audits, setAudits] = useState<Audit[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [view, setView] = useState<View>("list");
  const autoTried = useRef(false);

  const fromConsole = useMemo(() => {
    try { return sessionStorage.getItem("ares-audit"); } catch { return null; }
  }, []);

  const load = useCallback(async () => {
    setError(null);
    try {
      const list = await ares.audits();
      rememberCompanies(list);
      // The company chosen in ARES Console goes first.
      list.sort((a, b) => (a.id === fromConsole ? -1 : b.id === fromConsole ? 1 : 0));
      setAudits(list);
    } catch (e) {
      setAudits([]);
      setError((e as Error).message);
    }
  }, [fromConsole]);

  useEffect(() => { if (hasToken) load(); }, [hasToken, load]);

  const choose = useCallback(async (a: Audit) => {
    // Quick-check or test data stays out of a company unless the person says it belongs there.
    const loose = looseLocalWork();
    let bring = false;
    if (loose > 0) {
      bring = window.confirm(
        `This device has ${loose} item(s) from a quick check or test. They belong to no company.\n\n` +
        `OK: they are real data for ${a.site_name}. Add them and share them with the team.\n` +
        `Cancel: keep them out of this company.`,
      );
      if (!bring && !window.confirm(
        `Open ${a.site_name} without them?\n\n` +
        `OK: remove the ${loose} item(s) from this device and open the company. Download them as Excel first if you need them.\n` +
        `Cancel: stay here.`,
      )) return;
    }
    setBusy(a.id);
    try {
      await switchToAudit(a, bring);
      toast.success(`Working on ${a.site_name}`);
    } catch (e) {
      setBusy(null);
      if (useWork.getState().audit?.id !== a.id) return void toast.error((e as Error).message);
      // Chosen, but the first sync failed (offline): it retries in the background.
      toast.warning((e as Error).message);
    }
    try { sessionStorage.removeItem("ares-audit"); } catch { /* ignore */ }
    setBusy(null);
    onDone?.();
  }, [onDone]);

  // Opened from ARES Console with a company already chosen: go straight in (first screen only).
  useEffect(() => {
    if ((onDone && !autoChoose) || autoTried.current || !audits || !fromConsole) return;
    autoTried.current = true;
    const a = audits.find((x) => x.id === fromConsole);
    if (a) choose(a);
  }, [audits, fromConsole, choose, onDone, autoChoose]);

  const quick = async () => {
    setBusy("quick");
    try {
      await startQuickCheck();
    } catch (e) {
      setBusy(null);
      return void toast.error((e as Error).message);
    }
    setBusy(null);
    toast.message("Quick check: nothing is sent to the team. Data stays on this device.");
    onDone?.();
  };

  const shell = (body: React.ReactNode) => (
    <div className={onDone && !autoChoose ? "" : "min-h-screen bg-[#F5F5F5] text-black flex items-start sm:items-center justify-center px-4 py-8"}>
      <div className="w-full max-w-xl space-y-5">{body}</div>
    </div>
  );

  if (view === "new") {
    return shell(<NewCompany onBack={() => setView("list")} onCreated={choose} />);
  }

  return shell(
    <>
      <div className="flex items-center gap-3">
        <img src={asset("/logo.png")} alt="" className="h-11 w-11 rounded-xl bg-white object-contain" />
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.03em] text-black">Which company?</h1>
          <p className="text-sm text-neutral-500">Pick the audit you are working on, so the team sees your work as you save it.</p>
        </div>
      </div>

      {!hasToken ? (
        <p className="rounded-2xl bg-amber-600/10 px-4 py-3 text-sm text-amber-900">
          You signed in without a connection to ARES Console, so team companies can&apos;t be shown.
          Use a quick check now, or sign out and in again when you are online.
        </p>
      ) : (
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-[13px] font-semibold text-neutral-600">Continue a company</h2>
            <button onClick={load} className="flex items-center gap-1 text-xs font-semibold text-black/70 hover:text-black">
              <RefreshCw className="size-3.5" /> Refresh
            </button>
          </div>
          {audits === null && <p className="text-sm text-neutral-500">Loading companies…</p>}
          {error && <p className="rounded-2xl bg-amber-600/10 px-4 py-3 text-sm text-amber-900">{error}</p>}
          {audits?.length === 0 && !error && (
            <p className="text-sm text-neutral-500">No open companies yet. Start a new one below.</p>
          )}
          <ul className="space-y-2">
            {audits?.map((a) => (
              <li key={a.id}>
                <button
                  disabled={!!busy}
                  onClick={() => choose(a)}
                  className="flex w-full items-center gap-3 rounded-[20px] border border-black/[0.08] bg-white p-4 text-left transition-colors hover:border-black/25 disabled:opacity-60"
                >
                  <CompanyLogo fileId={a.logo_file_id} size={44} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-semibold text-neutral-900">{a.site_name}</span>
                    <span className="block text-xs text-neutral-500">
                      {a.industry_tag} · {a.title} · {a.fy} · {a.status.replace("_", " ")}
                    </span>
                    {a.id === fromConsole && <span className="mt-1 inline-block rounded bg-violet-500/15 px-2 py-0.5 text-[11px] text-violet-700">Chosen in ARES Console</span>}
                  </span>
                  {busy === a.id ? <RefreshCw className="size-4 animate-spin text-neutral-500" /> : <ChevronRight className="size-4 text-neutral-500" />}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {hasToken && (
          <Button onClick={() => setView("new")} disabled={!!busy} className="h-12 gap-2">
            <Plus className="size-4" /> Start a new company
          </Button>
        )}
        <Button onClick={quick} disabled={!!busy} variant="secondary" className="h-12 gap-2">
          <Zap className="size-4" /> Quick check
        </Button>
      </div>
      <p className="text-xs text-neutral-500">
        A quick check works without a company: nothing is sent to the server, and the data stays on this device and in its own PDF / Excel.
      </p>
    </>,
  );
}

// ---------- start a new company ----------
// The same details ARES Console asks (Audits > New audit), so every app and the report know the plant.
// The company logo is added in ARES Console.
const FIELD = "h-10 w-full rounded-xl border border-black/10 bg-white px-3 text-sm text-neutral-900";
function NewCompany({ onBack, onCreated }: { onBack: () => void; onCreated: (a: Audit) => void }) {
  const [opts, setOpts] = useState<AuditOptions | null>(null);
  const [form, setForm] = useState({
    client_name: "", site_name: "", sector: "", district: "", state: "Gujarat", pincode: "",
    fy: "", work_type: "detailed", contract_demand_kva: "", msme_no: "",
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    ares.auditOptions().then((o) => { setOpts(o); setForm((f) => ({ ...f, fy: f.fy || o.fy })); })
      .catch((e) => { setOpts({ sectors: {}, fy: "" }); toast.error((e as Error).message); });
  }, []);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    let v = e.target.value;
    if (k === "pincode") v = v.replace(/\D/g, "").slice(0, 6);
    setForm({ ...form, [k]: v });
  };
  const fys = (() => {
    const y = Number((opts?.fy || "FY2026-27").slice(2, 6));
    return [y + 1, y, y - 1].map((x) => `FY${x}-${String((x + 1) % 100).padStart(2, "0")}`);
  })();

  async function create() {
    if (!form.client_name.trim() || !form.site_name.trim()) return toast.error("Company name and plant name are needed.");
    if (!form.sector) return toast.error("Choose the plant type.");
    if (!form.district.trim() || !form.state) return toast.error("District and state, please.");
    if (!/^[1-9]\d{5}$/.test(form.pincode)) return toast.error("The pincode is six digits.");
    setSaving(true);
    try {
      const r = await ares.createAudit({ ...form, client_name: form.client_name.trim(), site_name: form.site_name.trim(), district: form.district.trim(), msme_no: form.msme_no.trim() });
      const a = r.audits.find((x) => x.id === r.audit_id);
      if (!a) throw new Error("The company was created, but it is not in your list. Refresh and pick it.");
      onCreated(a);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const sel = (k: keyof typeof form, items: [string, string][], placeholder?: string) => (
    <select value={form[k]} onChange={set(k)} className={FIELD}>
      {placeholder !== undefined && <option value="">{opts ? placeholder : "Loading…"}</option>}
      {items.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
    </select>
  );

  return (
    <>
      <button onClick={onBack} className="flex items-center gap-1 text-sm text-neutral-500 hover:text-neutral-900">
        <ArrowLeft className="size-4" /> Back
      </button>
      <div>
        <h1 className="text-xl font-semibold text-neutral-900">Start a new company</h1>
        <p className="text-sm text-neutral-500">
          If a teammate already started the same company and plant, you join theirs instead of making a second one.
          The company logo is added in ARES Console.
        </p>
      </div>
      <div className="space-y-4">
        <div className="space-y-2"><Label>Company name</Label><Input value={form.client_name} onChange={set("client_name")} placeholder="Company name as registered" /></div>
        <div className="space-y-2"><Label>Plant name</Label><Input value={form.site_name} onChange={set("site_name")} placeholder="Plant or unit name" /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2"><Label>Plant type</Label>{sel("sector", Object.entries(opts?.sectors || {}), "Choose…")}</div>
          <div className="space-y-2"><Label>Type of work</Label>{sel("work_type", Object.entries(opts?.work_types || { detailed: "Detailed energy audit" }))}</div>
          <div className="space-y-2"><Label>District</Label><Input value={form.district} onChange={set("district")} placeholder="e.g. Surat" /></div>
          <div className="space-y-2"><Label>State</Label>{sel("state", (opts?.states || ["Gujarat"]).map((x) => [x, x] as [string, string]))}</div>
          <div className="space-y-2"><Label>Pincode</Label><Input value={form.pincode} onChange={set("pincode")} inputMode="numeric" placeholder="394230" /></div>
          <div className="space-y-2"><Label>Financial year</Label>{sel("fy", fys.map((x) => [x, x] as [string, string]))}</div>
          <div className="space-y-2"><Label>Plant contract demand (kVA)</Label><Input value={form.contract_demand_kva} onChange={set("contract_demand_kva")} inputMode="decimal" placeholder="From the electricity bill" /></div>
          <div className="space-y-2"><Label>MSME (Udyam) number</Label><Input value={form.msme_no} onChange={set("msme_no")} placeholder="Leave empty if none" /></div>
        </div>
        <p className="text-xs text-neutral-500">
          The company and plant names stay private to the team. Reports show only the industry tag, made from the plant type and the district.
        </p>
        <Button onClick={create} disabled={saving} className="h-12 w-full">
          {saving ? "Creating…" : "Create and start"}
        </Button>
      </div>
    </>
  );
}
