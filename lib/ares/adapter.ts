"use client";
// How Fan Flow's data becomes ARES Console records, and back (the sync engine is lib/ares/share.ts, the
// same in every AR app). A fan record keeps its own field names (also the Excel columns) and, for the
// reporting tool, the results worked out on the device ("results").
// Photos are kept once on the device ("dev-photo:<id>") and shared as "ares-photo:<id>".
import { useAppStore, type CompanyProfile, type FanEntry } from "@/lib/store";
import { calcFan, FAN_TYPES } from "@/lib/fan-calc";
import { photoRef, PHOTO_PREFIX } from "@/lib/ares/photos";
import { useWork, type Adapter, type Describable, type Item, type PhotoNeed } from "@/lib/ares/share";

const PROFILE_FIELDS = ["companyName", "area", "district", "state", "pincode", "overallConsumption"] as const;
// One company-profile record per app and audit (record IDs are unique across apps in ARES Console).
export const profileId = (auditId: string) => `cp-blower-${auditId}`.replace(/[^A-Za-z0-9-]/g, "-");
const when = (iso: string | null | undefined, fallback: number) => Date.parse(iso || "") || fallback;
const listOf = () => useAppStore.getState().fans || [];
const PHOTOS = [
  { field: "blowerPhoto", kind: "photo", label: "fan" },
  { field: "nameplatePhoto", kind: "photo", label: "name-plate" },
  { field: "thermalPhoto", kind: "thermal", label: "thermal image" },
] as const;

/** The headline results stored with the record, so the Console and the reporting tool can read them. */
export function results(d: FanEntry) {
  const r = calcFan(d);
  const round = (v: number | null | undefined, n = 2) => (v === null || v === undefined || !Number.isFinite(v) ? null : Number(v.toFixed(n)));
  return {
    fanType: FAN_TYPES[d.fanType]?.label ?? d.fanType, areaM2: round(r.areaM2, 4), density: round(r.density, 4),
    velocity: round(r.velocity, 2), qM3s: round(r.qM3s, 3), qM3h: round(r.qM3h, 0), dpMmwc: round(r.dpMmwc, 1),
    airKw: round(r.airKw, 2), inputKw: round(r.inputKw, 2), shaftKw: round(r.shaftKw, 2), fanEff: round(r.fanEff, 1), systemEff: round(r.systemEff, 1),
    bench: r.bench, benchVerdict: r.benchVerdict, flowPctOfRated: round(r.flowPctOfRated, 0), headPctOfRated: round(r.headPctOfRated, 0),
    motorLoadPct: round(r.motorLoadPct, 0), specificKw: round(r.specificKw, 3),
    annualKwh: round(r.annualKwh, 0), annualCost: round(r.annualCost, 0), targetEffPct: round(r.targetEff, 1),
    annualSavingKwh: round(r.annualSavingKwh, 0), annualSavingCost: round(r.annualSavingCost, 0),
    recommendations: r.recommendations,
  };
}

export const adapter: Adapter = {
  kinds: ["company_profile", "blower"],

  collect(auditId) {
    const { profile } = useAppStore.getState();
    const now = Date.now();
    const items: Item[] = [];
    if (profile?.companyName) {
      items.push({ id: profileId(auditId), kind: "company_profile", takenAt: when(profile.updatedAt, now),
        payload: Object.fromEntries(PROFILE_FIELDS.map((f) => [f, profile[f]])) });
    }
    for (const d of listOf()) {
      const tag = d.tag?.trim() || "fan";
      const payload: Record<string, unknown> = { ...d, results: results(d) };
      for (const p of PHOTOS) {
        const ref = photoRef(d[p.field], { auditId, recordId: d.id, field: p.field, tag, kind: p.kind, caption: `Fan ${tag}: ${p.label} photo` });
        if (ref) payload[p.field] = ref; else delete payload[p.field];
      }
      // The tag is sent, so the same fan is not recorded twice in one audit.
      items.push({ id: d.id, kind: "blower", tag: d.tag?.trim() || undefined, takenAt: when(d.createdAt, now), payload });
    }
    return items;
  },

  ids() {
    const out: Record<string, string> = {};
    for (const d of listOf()) out[d.id] = "blower";
    const audit = useWork.getState().audit;
    if (useAppStore.getState().profile?.companyName && audit) out[profileId(audit.id)] = "company_profile";
    return out;
  },

  apply(records, auditId) {
    const st = useAppStore.getState();
    let profile = st.profile;
    const list = [...(st.fans || [])];
    for (const r of records) {
      const p = r.payload;
      if (r.kind === "company_profile") {
        if (r.id !== profileId(auditId) || p._deleted) continue;
        profile = { id: profile?.id ?? r.id, companyName: "", area: "", district: "", state: "", pincode: "", overallConsumption: "",
          ...profile, ...(p as Partial<CompanyProfile>), updatedAt: new Date().toISOString() } as CompanyProfile;
      } else if (r.kind === "blower") {
        const i = list.findIndex((x) => x.id === r.id);
        if (p._deleted) { if (i >= 0) list.splice(i, 1); continue; }
        const { results: _r, ...fields } = p as Record<string, unknown>;
        void _r; // worked out again on this device
        const got = fields as unknown as FanEntry;
        const row: FanEntry = { ...got, readings: Array.isArray(got.readings) ? got.readings : [], id: r.id };
        const mine = i >= 0 ? list[i] : null;
        for (const ph of PHOTOS) {
          const own = mine?.[ph.field];
          if (own && !own.startsWith(PHOTO_PREFIX) && typeof row[ph.field] === "string" && row[ph.field]!.startsWith(PHOTO_PREFIX)) row[ph.field] = own;
        }
        if (i >= 0) list[i] = row; else list.push(row);
      }
    }
    useAppStore.setState({ profile, fans: list });
    return [] as PhotoNeed[]; // pictures are fetched when shown (<PhotoThumb>)
  },

  setPhoto() { /* teammates' pictures are fetched when shown */ },

  reset() {
    useAppStore.setState({ profile: null, fans: [] });
  },

  looseWork() {
    const s = useAppStore.getState();
    return (s.fans || []).length + (s.profile?.companyName ? 1 : 0);
  },

  watch(onChange) {
    return useAppStore.subscribe((s, prev) => {
      if (s.profile !== prev.profile || s.fans !== prev.fans) onChange();
    });
  },

  describe(r: Describable) {
    if (r.kind === "company_profile") return "Company details";
    return `Fan ${String((r.payload as { tag?: string }).tag ?? r.tag ?? "")}`.trim();
  },
};
