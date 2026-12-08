"use client";
// Sharing one company's data with the AR team through ARES Console, the only home of the data
// (ARES Console docs/DATA_SHARING.md (ARES Console docs), docs/SYNC_API.md). The same in every AR app; what
// differs is lib/ares/app.ts (the app's code) and lib/ares/adapter.ts (its records).
//
//   A company is an audit in the Console (AU-2627-0007, industry tag TX-SRT-001).
//   This device works on one audit at a time, or on a quick check that never leaves the device.
//   Everything is saved on the device first; a sync sends what changed (photos first, then the
//   records that point to them) and brings back what the team recorded. Nothing is overwritten
//   silently: if two people changed the same record, both are shown and the person chooses.
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { APP } from "@/lib/ares/app";
import { consoleCall, ConsoleError, type Audit } from "@/lib/ares/console";
import { useAuthStore } from "@/lib/auth-store";
import { adapter } from "@/lib/ares/adapter";
import { fetchPhoto, pendingPhotoCount, retryFailedPhotos, uploadPending } from "@/lib/ares/photos";

export type { Audit } from "@/lib/ares/console";
export { ConsoleError } from "@/lib/ares/console";

// ---------- what an app's adapter provides ----------
export type Item = { id: string; kind: string; tag?: string; takenAt: number; payload: Record<string, unknown> };
export type Incoming = { id: string; audit_id?: string; kind: string | null; tag: string | null; version: number; recorded_by?: string; updated_by_name?: string | null; payload: Record<string, unknown> & { _deleted?: boolean } };
export type Describable = { kind: string | null; tag?: string | null; payload: Record<string, unknown> };
export type PhotoNeed = { recordId: string; field: string; ref: string };
export type Adapter = {
  kinds: string[];
  collect(auditId: string): Item[];
  /** Every record on this device, id -> kind (cheap: used to notice what the person deletes). */
  ids(): Record<string, string>;
  apply(records: Incoming[], auditId: string): PhotoNeed[];
  setPhoto(recordId: string, field: string, dataUrl: string): void;
  reset(): void;
  looseWork(): number;
  watch(onChange: () => void): () => void;
  describe(r: Describable): string;
};

/** The company as registered for the audit in ARES Console (Audits > New audit): the apps fill their own
 *  company profile from it, so the company is typed once. */
export type ConsoleProfile = {
  audit_id: string; company_name: string; plant_name: string; plant_type: string; plant_type_name: string;
  district: string; state: string; pincode: string; fy: string; work_type: string; work_type_name: string;
  contract_demand_kva: number | null; msme_no: string; industry_tag: string; logo_file_id: string | null;
  /** Where the company is in the AR process (ARES Console lib/stages.js): "walkthrough", "detailed" … */
  stage?: string; stage_label?: string; stage_at?: number | null;
};
export type AuditOptions = { sectors: Record<string, string>; work_types?: Record<string, string>; states?: string[]; fy: string };
export type NewAudit = {
  client_name: string; site_name: string; sector: string; cluster?: string; title?: string; // cluster: made from the district by the Console
  district?: string; state?: string; pincode?: string; fy?: string; work_type?: string; contract_demand_kva?: string; msme_no?: string;
};
export type SharedProfile = Partial<Record<"companyName" | "area" | "district" | "state" | "pincode" | "overallConsumption", string | number>>;
export type ProfileOffer = { app: string; saved_at: number; saved_by: string | null; profile: SharedProfile };
export type Conflict = { id: string; kind: string; label: string; mine: Record<string, unknown>; theirs: Record<string, unknown>; theirVersion: number; theirBy: string | null };

export const ares = {
  audits: () => consoleCall<{ audits: Audit[] }>("GET", "/api/device/me").then((r) => r.audits),
  auditOptions: () => consoleCall<AuditOptions>("GET", "/api/device/audit-options"),
  auditProfile: (auditId: string) =>
    consoleCall<{ profile: ConsoleProfile }>("GET", `/api/device/audit-profile?audit_id=${encodeURIComponent(auditId)}`).then((r) => r.profile),
  createAudit: (b: NewAudit) =>
    consoleCall<{ audit_id: string; audits: Audit[] }>("POST", "/api/device/audits", b),
  companyProfiles: (auditId: string) =>
    consoleCall<{ site: { name: string; client_name: string }; profiles: ProfileOffer[] }>("GET", `/api/device/company-profiles?audit_id=${encodeURIComponent(auditId)}`),
};

// ---------- one company on this device, in every browser tab ----------
// ARES Console opens an app in a browser tab, and the same app can be open in two tabs. They share the
// device's storage: a tab still on the last company must never write that company back after another
// tab switched (its records would then show, and be saved, under the new company). Every switch of
// company raises a counter kept on the device; a tab that finds the counter higher than the one it
// started with is out of date: it writes nothing more and reloads onto the company now chosen.
const EPOCH_KEY = `${APP.storePrefix}-ares-epoch`;
const readEpoch = () => { try { return Number(localStorage.getItem(EPOCH_KEY)) || 0; } catch { return 0; } };
let myEpoch = typeof window === "undefined" ? 0 : readEpoch();
let stale = false;
function bumpEpoch() {
  myEpoch = Math.max(readEpoch(), myEpoch) + 1;
  try { localStorage.setItem(EPOCH_KEY, String(myEpoch)); } catch { /* storage blocked: one tab only */ }
}
function goStale() {
  if (stale) return;
  stale = true;
  try { window.location.reload(); } catch { /* ignore */ }
}
/** True when another tab of this app changed company since this tab started (it then reloads). */
export function tabIsStale(): boolean {
  if (!stale && typeof window !== "undefined" && readEpoch() > myEpoch) goStale();
  return stale;
}
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => { if (e.key === EPOCH_KEY && Number(e.newValue) > myEpoch) goStale(); });
}
const guardedStorage = {
  getItem: (k: string) => localStorage.getItem(k),
  setItem: (k: string, v: string) => { if (!tabIsStale()) localStorage.setItem(k, v); },
  removeItem: (k: string) => { if (!tabIsStale()) localStorage.removeItem(k); },
};

// ---------- what this device is working on ----------
type Work = {
  mode: "audit" | "quick" | null;
  audit: Audit | null;
  since: number;                        // next_since from the last sync
  sent: Record<string, string>;         // record id -> payload the Console has (JSON)
  kinds: Record<string, string>;        // record id -> kind
  deleted: Record<string, string>;      // deleted here by the person, not yet sent: id -> kind
  versions: Record<string, number>;     // record id -> the Console's version (base_version for edits)
  conflicts: Conflict[];
  lastSync: number | null;
  lastError: string | null;
  syncing: boolean;
  live: boolean;                        // live updates connected
  consoleProfile: ConsoleProfile | null; // the company as registered in ARES Console (kept for offline use)
  owner: string | null;                 // the audit the data on this device belongs to (null: no company / quick check)
  homes: Record<string, string>;        // record id -> the audit it belongs to in the Console (kept across switches)
  chooseAudit: (a: Audit) => void;
  quickCheck: () => void;
  clear: () => void;
};
const fresh = { since: 0, sent: {}, kinds: {}, versions: {}, deleted: {}, conflicts: [], lastSync: null, lastError: null };

export const useWork = create<Work>()(
  persist(
    (set) => ({
      mode: null, audit: null, ...fresh, syncing: false, live: false, consoleProfile: null, owner: null, homes: {},
      chooseAudit: (a) => { bumpEpoch(); set({ mode: "audit", audit: a, ...fresh, consoleProfile: null, owner: a.id }); },
      quickCheck: () => { bumpEpoch(); set({ mode: "quick", audit: null, ...fresh, owner: null }); },
      clear: () => { bumpEpoch(); set({ mode: null, audit: null, ...fresh, owner: null }); },
    }),
    {
      name: `${APP.storePrefix}-ares-work`,
      storage: createJSONStorage(() => guardedStorage),
      partialize: ({ syncing, live, ...rest }) => rest,
    },
  ),
);

const token = () => useAuthStore.getState().consoleToken;

/** Changes on this device the Console does not have yet (0 outside an audit), photos included. */
export function unsentCount(): number {
  const w = useWork.getState();
  return w.mode === "audit" && w.audit ? changedRecords(w.audit.id).length + pendingPhotoCount() : 0;
}

/** Data on this device that belongs to no company yet (quick check / first start). */
export function looseLocalWork(): number {
  const w = useWork.getState();
  if (w.mode === "audit" || w.owner) return 0;
  dropForeign(null);
  return adapter.looseWork();
}

/**
 * Work on an audit. Another audit's data leaves this device only once the team has all of it.
 * Data that belongs to no company (a quick check, a test) never joins a company by itself: it comes
 * along only with `bringLoose`, which needs the person's yes. Otherwise it is cleared from this device.
 */
export async function switchToAudit(a: Audit, bringLoose = false) {
  const w = useWork.getState();
  if (w.mode === "audit" && w.audit?.id === a.id) return;
  if (w.mode === "audit" && w.audit) await leaveAudit(w.audit);
  // Data still here from another company (left without switching, e.g. signed out and kept) is
  // that company's, already on the Console: it is cleared here, never sent as this company's.
  else if (w.owner && w.owner !== a.id) quietly(() => adapter.reset());
  else if (!bringLoose && looseLocalWork() > 0) quietly(() => adapter.reset());
  // Records that belong to another audit in the Console are that audit's: taken off this device.
  dropForeign(a.id);
  useWork.getState().chooseAudit(a);
  verifyNext = true;
  await loadConsoleProfile().catch(() => { /* offline: filled on the next start */ });
  await syncNow();
}

/**
 * Fetch the company as registered in ARES Console and fill this app's company profile from it: name,
 * plant, district, state and pincode. What the engineer already typed is kept; the plant always
 * follows the Console. The profile is then shared like any change.
 */
export async function loadConsoleProfile(): Promise<ConsoleProfile | null> {
  const w = useWork.getState();
  if (w.mode !== "audit" || !w.audit) return null;
  const p = await ares.auditProfile(w.audit.id);
  if (useWork.getState().audit?.id !== p.audit_id) return null;
  useWork.setState({ consoleProfile: p });
  const id = `cp-${APP.code}-${p.audit_id}`.replace(/[^A-Za-z0-9-]/g, "-");
  const current = adapter.collect(p.audit_id).find((i) => i.kind === "company_profile")?.payload || {};
  const pick = (mine: unknown, theirs: string) => (mine != null && String(mine).trim() !== "" ? mine : theirs);
  const merged: Record<string, unknown> = {
    ...current,
    companyName: pick(current.companyName, p.company_name),
    area: p.plant_name || current.area || "",
    district: pick(current.district, p.district),
    state: pick(current.state, p.state),
    pincode: pick(current.pincode, p.pincode),
    overallConsumption: current.overallConsumption ?? "",
  };
  const changed = ["companyName", "area", "district", "state", "pincode"].some((k) => String(merged[k] ?? "") !== String(current[k] ?? ""));
  if (changed) adapter.apply([{ id, kind: "company_profile", tag: null, version: 0, payload: merged }], p.audit_id);
  return p;
}

/** Leave the company for a quick check (its data stays on the Console and is cleared here). */
export async function startQuickCheck() {
  const w = useWork.getState();
  if (w.mode === "audit" && w.audit) await leaveAudit(w.audit);
  useWork.getState().quickCheck();
}

async function leaveAudit(a: Audit) {
  try { await syncNow(); } catch { /* checked just below */ }
  const n = unsentCount();
  if (n > 0) throw new ConsoleError(`${n} change(s) for ${a.site_name} have not reached the team yet. Connect to the internet, let it sync, then switch.`, 0);
  if (useWork.getState().conflicts.length) throw new ConsoleError(`Choose which version to keep for ${a.site_name} first (see the company bar).`, 409);
  quietly(() => adapter.reset());
  useWork.setState({ owner: null });
}

// ---------- records ----------
type OutRecord = { id: string; audit_id: string; kind: string; tag?: string; taken_at: number; saved_at: number; base_version?: number; payload: Record<string, unknown> };
type SyncReply = {
  results: { id: string; status: "stored" | "updated" | "unchanged" | "conflict" | "refused"; version?: number; reason?: string; server?: Incoming }[];
  records: Incoming[];
  more: boolean;
  next_since: number;
  elsewhere?: string[];   // of check_ids: the records that belong to another company
};

function changedRecords(auditId: string): OutRecord[] {
  const { sent, versions, deleted, conflicts } = useWork.getState();
  const now = Date.now();
  const held = new Set(conflicts.map((c) => c.id)); // waiting for the person's choice
  const out: OutRecord[] = [];
  const present = new Set<string>();
  for (const it of adapter.collect(auditId)) {
    present.add(it.id);
    if (held.has(it.id)) continue;
    const json = JSON.stringify(it.payload);
    if (sent[it.id] === json) continue;
    if (tooMany(it.id)) continue;   // looks like a loop: sent again after a short wait
    out.push({ id: it.id, audit_id: auditId, kind: it.kind, tag: it.tag, taken_at: Math.min(it.takenAt, now), saved_at: now, base_version: versions[it.id], payload: it.payload });
  }
  // Deleted here by the person (watchDeletions): the team is told; the Console keeps the record's
  // history. A record merely missing from this device is NEVER sent as deleted (see healMissing).
  for (const [id, kind] of Object.entries(deleted)) {
    if (present.has(id) || held.has(id)) continue;
    if (sent[id] && (JSON.parse(sent[id] || "{}") as { _deleted?: boolean })._deleted) continue;
    out.push({ id, audit_id: auditId, kind, taken_at: now, saved_at: now, base_version: versions[id], payload: { _deleted: true } });
  }
  return out;
}

/** At most 500 records and about 6 MB per call (the Console takes 8 MB). */
function batch(out: OutRecord[]): OutRecord[] {
  const b: OutRecord[] = [];
  let bytes = 0;
  for (const r of out) {
    const n = JSON.stringify(r).length;
    if (b.length && (b.length >= 500 || bytes + n > 6_000_000)) break;
    b.push(r); bytes += n;
  }
  return b;
}

async function fetchPhotos(needs: PhotoNeed[]) {
  for (const n of needs) {
    const dataUrl = await fetchPhoto(n.ref, token());
    if (dataUrl) quietly(() => adapter.setPhoto(n.recordId, n.field, dataUrl));
  }
}

function remember(records: (Incoming | OutRecord)[], versions: Record<string, number | undefined>, held?: Map<string, string>) {
  const w = useWork.getState();
  const sent = { ...w.sent }, kinds = { ...w.kinds }, vers = { ...w.versions }, deleted = { ...w.deleted };
  const homes = { ...(w.homes || {}) }, home = w.mode === "audit" ? w.audit?.id : undefined;
  for (const r of records) {
    if (home) homes[r.id] = home;
    sent[r.id] = held?.get(r.id) ?? JSON.stringify(r.payload);
    if (r.kind) kinds[r.id] = r.kind;
    if (versions[r.id]) vers[r.id] = versions[r.id]!;
    if ((r.payload as { _deleted?: boolean })._deleted) delete deleted[r.id];
  }
  useWork.setState({ sent, kinds, versions: vers, deleted, homes });
}

/** Takes off this device every record that belongs to an audit other than `auditId` in the
 *  Console (null: to any audit). They are safe there; here they would look like this company's. */
export function dropForeign(auditId: string | null): number {
  const homes = useWork.getState().homes || {};
  const gone = Object.entries(adapter.ids()).filter(([id]) => homes[id] && homes[id] !== auditId);
  if (gone.length) quietly(() => adapter.apply(gone.map(([id, kind]) => ({ id, kind, tag: null, version: 0, payload: { _deleted: true } })), auditId || ""));
  return gone.length;
}

// ---------- deletions, made safe ----------
// Only a record that disappears while the app is running, because the person deleted it, is sent
// as deleted. Records removed by the engine itself (a teammate's deletion, a company switch, sign
// out) are not, and neither is anything missing when the app starts (device storage cleared).
let quiet = 0;
/** What this device holds for these records now, as it would send them. */
function heldNow(auditId: string, ids: string[]): Map<string, string> {
  const want = new Set(ids), out = new Map<string, string>();
  for (const it of adapter.collect(auditId)) if (want.has(it.id)) out.set(it.id, JSON.stringify(it.payload));
  return out;
}

// A record sent again and again without the person touching it is a loop (two copies of the app
// handing it back and forth); after four sends in two minutes it waits out the two minutes.
const recentSends = new Map<string, number[]>();
function tooMany(id: string): boolean {
  const now = Date.now(), list = (recentSends.get(id) || []).filter((t) => t > now - 120000);
  recentSends.set(id, list);
  return list.length >= 4;
}
function noteSend(id: string) { (recentSends.get(id) || recentSends.set(id, []).get(id)!).push(Date.now()); }

/** Run an engine change to the app's data without it counting as the person's deletions. */
export function quietly<T>(fn: () => T): T {
  quiet++;
  try { return fn(); } finally { quiet--; }
}

/** Start noticing the person's deletions (called by the company gate while an audit is open). */
export function watchDeletions(): () => void {
  let prev = adapter.ids();
  return adapter.watch(() => {
    const cur = adapter.ids();
    if (!quiet && useWork.getState().mode === "audit") {
      const gone = Object.entries(prev).filter(([id]) => !(id in cur));
      if (gone.length) useWork.setState((s) => ({ deleted: { ...s.deleted, ...Object.fromEntries(gone) } }));
    }
    prev = cur;
  });
}

/**
 * Self-healing: records the team has (sent) that are missing here without being deleted by the
 * person (e.g. the phone's storage was cleared) are fetched again instead of being deleted.
 */
function healMissing() {
  const w = useWork.getState();
  const here = adapter.ids();
  const missing = Object.entries(w.sent).filter(([id, json]) =>
    !(id in here) && !(id in w.deleted) && json && !(JSON.parse(json) as { _deleted?: boolean })._deleted);
  if (!missing.length) return 0;
  const sent = { ...w.sent }, versions = { ...w.versions };
  for (const [id] of missing) { delete sent[id]; delete versions[id]; }
  useWork.setState({ sent, versions, since: 0 }); // the next pull brings them back
  return missing.length;
}

let running: Promise<{ sent: number; received: number; problems: string[] }> | null = null;
// The first sync after the app opens (or a company is chosen) asks the Console which records held
// here belong to another company (an older app version filed every company's records under the one
// open) and takes those off this device. Nothing else is removed: work the Console refused for
// another reason stays for the person to correct.
let verifyNext = true;

/** Send what changed here (photos first), then bring back what the team recorded. */
export function syncNow(): Promise<{ sent: number; received: number; problems: string[] }> {
  if (running) return running;
  running = doSync().finally(() => { running = null; });
  return running;
}

async function doSync() {
  const w = useWork.getState();
  if (tabIsStale()) return { sent: 0, received: 0, problems: [] }; // another tab changed company: this one reloads
  if (w.mode !== "audit" || !w.audit) return { sent: 0, received: 0, problems: [] };
  if (!token()) throw new ConsoleError("Sign in again to share your work with the team (it is kept on this device).", 401);
  useWork.setState({ syncing: true });
  const auditId = w.audit.id;
  dropForeign(auditId);
  let sent = 0, received = 0;
  const problems: string[] = [];
  const verify = verifyNext;
  let elsewhere: string[] = [];
  try {
    const healed = healMissing();
    if (healed) problems.push(`${healed} record(s) missing on this device are being fetched again from the team`);
    retryFailedPhotos();
    await uploadPending(token());
    for (let round = 0; round < 40; round++) {
      const out = batch(changedRecords(auditId));
      const check = verify && round === 0 ? Object.keys(adapter.ids()) : undefined;
      const reply = await consoleCall<SyncReply>("POST", "/api/sync", { audit_id: auditId, since: useWork.getState().since, records: out, sessions: [], check_ids: check });
      // Only this company's records: anything else the Console sends is not shown here.
      reply.records = reply.records.filter((r) => !r.audit_id || r.audit_id === auditId);
      if (check) {
        elsewhere = (reply.elsewhere || []).filter((id) => !out.some((o) => o.id === id));
        if (Array.isArray(reply.elsewhere)) verifyNext = false;   // an older Console does not answer: ask again next time
      }
      const accepted: OutRecord[] = [];
      const foreign: string[] = [];
      let noAccess = false;
      for (const o of out) noteSend(o.id);
      const vers: Record<string, number | undefined> = {};
      const newConflicts: Conflict[] = [];
      for (const res of reply.results) {
        const rec = out.find((o) => o.id === res.id);
        if (!rec) continue;
        if (res.status === "conflict" && res.server) {
          newConflicts.push({ id: rec.id, kind: rec.kind, label: adapter.describe(rec), mine: rec.payload, theirs: res.server.payload,
            theirVersion: res.server.version, theirBy: res.server.updated_by_name || res.server.recorded_by || null });
        } else if (res.status === "refused" && /not assigned to this audit|no longer in ARES Console/i.test(res.reason || "")) {
          // About this person and company, not this record: nothing is marked as sent, so the work
          // stays safe here and goes by itself once they are back on the company.
          noAccess = true;
          problems.push(res.reason || "refused");
        } else if (res.status === "refused") {
          problems.push(`${adapter.describe(rec)}: ${res.reason || "refused"}`);
          accepted.push(rec); // not sent again until it changes, so one refusal does not block the rest
          // A record that belongs to another company (its ID is that company's) is not this
          // company's work: it is taken off this device rather than kept failing.
          if (/already used elsewhere/i.test(res.reason || "")) foreign.push(rec.id);
        } else {
          accepted.push(rec); vers[rec.id] = res.version; sent++;
        }
      }
      remember(accepted, vers);
      if (foreign.length) quietly(() => adapter.apply(foreign.map((id) => ({ id, kind: out.find((o) => o.id === id)?.kind || null, tag: null, version: 0, payload: { _deleted: true } })), auditId));
      if (newConflicts.length) useWork.setState((s) => ({ conflicts: [...s.conflicts.filter((c) => !newConflicts.some((n) => n.id === c.id)), ...newConflicts] }));
      useWork.setState({ since: reply.next_since });
      const theirs = reply.records.filter((r) => !out.some((o) => o.id === r.id));
      if (theirs.length) {
        const needs = quietly(() => adapter.apply(theirs, auditId));
        // Remember only what this app took in (and deletions). A record it deliberately leaves out,
        // such as another version's company profile, must not count as "missing here", or
        // healMissing would ask for everything again on every sync.
        const here = adapter.ids();
        const kept = theirs.filter((r) => r.id in here || (r.payload as { _deleted?: boolean })._deleted);
        remember(kept, Object.fromEntries(kept.map((r) => [r.id, r.version])), heldNow(auditId, kept.map((r) => r.id)));
        received += theirs.length;
        await fetchPhotos(needs);
      }
      // Photos referenced by records just accepted may now be uploadable (and vice versa).
      if (pendingPhotoCount()) await uploadPending(token());
      if (elsewhere.length) {
        // Another company's records: off this device (quietly: not the person's deletions).
        const here = adapter.ids(), stale = elsewhere.filter((id) => id in here);
        elsewhere = [];
        quietly(() => adapter.apply(stale.map((id) => ({ id, kind: here[id], tag: null, version: 0, payload: { _deleted: true } })), auditId));
        const s = { ...useWork.getState().sent }, v = { ...useWork.getState().versions };
        for (const id of stale) { delete s[id]; delete v[id]; }
        useWork.setState({ sent: s, versions: v });
        if (stale.length) problems.push(`${stale.length} record(s) of another company were taken off this device`);
      }
      if (noAccess) break; // trying again now cannot help, and would only repeat the message
      if (!reply.more && batch(changedRecords(auditId)).length === 0) break;
    }
    const said = [...new Set(problems)];
    useWork.setState({ lastSync: Date.now(), lastError: said.length ? said.join(" · ") : null });
    return { sent, received, problems: said };
  } catch (e) {
    useWork.setState({ lastError: (e as Error).message });
    throw e;
  } finally {
    useWork.setState({ syncing: false });
  }
}

/** The person chose a version for a record two people changed. */
export async function resolveConflict(id: string, keep: "mine" | "theirs") {
  const w = useWork.getState();
  const c = w.conflicts.find((x) => x.id === id);
  if (!c || !w.audit) return;
  if (keep === "theirs") {
    const needs = quietly(() => adapter.apply([{ id: c.id, kind: c.kind, tag: null, version: c.theirVersion, payload: c.theirs }], w.audit!.id));
    remember([{ id: c.id, kind: c.kind, tag: null, version: c.theirVersion, payload: c.theirs }], { [c.id]: c.theirVersion }, heldNow(w.audit!.id, [c.id]));
    await fetchPhotos(needs);
  } else {
    // Mine wins: sent again on top of their version.
    useWork.setState((s) => ({ versions: { ...s.versions, [c.id]: c.theirVersion }, sent: { ...s.sent, [c.id]: "" } }));
  }
  useWork.setState((s) => ({ conflicts: s.conflicts.filter((x) => x.id !== id) }));
  await syncNow().catch(() => {});
}
