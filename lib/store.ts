import { create } from "zustand";
import { persist, type StateStorage, createJSONStorage } from "zustand/middleware";
import { get, set, del } from "idb-keyval";

// Everything Fan Flow records, kept on the device (IndexedDB) and shared with the team through
// ARES Console (lib/ares/adapter.ts). Field names are also the Excel column names.
const idbStorage: StateStorage = {
  getItem: async (name) => (await get(name)) || null,
  setItem: async (name, value) => { await set(name, value); },
  removeItem: async (name) => { await del(name); },
};

export type CompanyProfile = {
  id: string;
  companyName: string;
  area: string;
  district: string;
  state: string;
  pincode: string;
  overallConsumption: string | number; // kWh / month
  updatedAt: string;
};

/** How the traverse is read: velocities (anemometer, m/s) or velocity pressures (pitot tube, mmWC). */
export type VelocityMode = "ms" | "mmwc";
export type DuctShape = "round" | "rect";

/** One fan or blower test. Field names are also the Excel columns and what Report Studio reads. */
export type FanEntry = {
  id: string;
  tag: string;
  service?: string | null;            // what it serves, e.g. Boiler ID fan
  location?: string | null;
  make?: string | null;
  fanType: string;                    // key of FAN_TYPES (BEE Table 5.1)
  coupling?: string | null;           // Direct / Belt / Coupling
  drive?: string | null;              // DOL / Star-delta / VFD / Soft starter
  fanMaterial?: string | null;
  ratedFlowCmh?: number | null;       // m³/h
  ratedHeadMmwc?: number | null;      // mmWC
  ratedSpeedRpm?: number | null;
  motorKw?: number | null;            // motor name-plate kW
  testDate?: string | null;

  // Duct at the measuring point
  ductShape: DuctShape;
  peripheryMm?: number | null;        // round duct: measured outside
  thicknessMm?: number | null;        // round duct wall (with insulation, if measured over it)
  diameterMm?: number | null;         // round duct inside diameter, when known instead
  widthMm?: number | null;            // rectangular duct, inside
  heightMm?: number | null;

  // Gas
  airTemp?: number | null;            // °C in the duct
  baroMmHg?: number | null;           // barometric pressure, 760 at sea level
  densityKgM3?: number | null;        // typed in to override the worked-out density

  // Traverse
  velocityMode: VelocityMode;
  pitotCoeff?: number | null;         // Cp: 1 for a standard (L-type) pitot, about 0.85 for an S-type
  readings: number[];

  // Pressures and power
  pDischarge?: number | null;         // static pressure, discharge side, mmWC
  pSuction?: number | null;           // static pressure, suction side, mmWC (negative under suction)
  inputKw?: number | null;            // measured electrical input
  motorEffPct?: number | null;
  driveEffPct?: number | null;        // transmission (belt) efficiency, 100 for direct drive
  speedRpm?: number | null;           // measured fan speed
  frequencyHz?: number | null;
  damperPct?: number | null;          // damper / vane opening

  // Energy audit
  hoursPerYear?: number | null;
  tariff?: number | null;             // ₹/kWh
  targetEffPct?: number | null;       // default: the bottom of the typical range

  observation?: string | null;
  blowerPhoto?: string | null;        // "dev-photo:<id>" here, "ares-photo:<id>" once shared
  nameplatePhoto?: string | null;
  thermalPhoto?: string | null;
  thermalImageNo?: string | null;

  recordedBy?: string | null;
  createdAt: string;
  updatedAt?: string | null;
  createdById?: string | null;
};

export function blankFan(createdById: string, recordedBy?: string | null): FanEntry {
  return {
    id: crypto.randomUUID(),
    tag: "",
    fanType: "cf_backward",
    coupling: "Direct",
    ductShape: "round",
    thicknessMm: 0,
    baroMmHg: 760,
    velocityMode: "mmwc",
    pitotCoeff: 1,
    readings: [],
    motorEffPct: 90,
    driveEffPct: 100,
    hoursPerYear: 7200,
    recordedBy: recordedBy ?? null,
    createdAt: new Date().toISOString(),
    createdById,
  };
}

type AppState = {
  profile: CompanyProfile | null;
  fans: FanEntry[];
  setProfile: (profile: CompanyProfile) => void;
  addFan: (d: FanEntry) => void;
  updateFan: (id: string, d: Partial<FanEntry>) => void;
  deleteFan: (id: string) => void;
  wipeData: () => void;
};

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      profile: null,
      fans: [],
      setProfile: (profile) => set({ profile }),
      addFan: (d) => set((s) => ({ fans: [...s.fans, { ...d, updatedAt: new Date().toISOString() }] })),
      updateFan: (id, d) => set((s) => ({
        fans: s.fans.map((x) => (x.id === id ? { ...x, ...d, updatedAt: new Date().toISOString() } : x)),
      })),
      deleteFan: (id) => set((s) => ({ fans: s.fans.filter((x) => x.id !== id) })),
      wipeData: () => set({ profile: null, fans: [] }),
    }),
    {
      name: "fan-flow-offline-storage",
      storage: createJSONStorage(() => idbStorage),
      merge: (persisted, current) => ({ ...current, ...(persisted as Partial<AppState>) }),
    },
  ),
);
