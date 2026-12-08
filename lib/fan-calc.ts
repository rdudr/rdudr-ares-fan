// ─────────────────────────────────────────────────────────────────────────────
// Fan Flow calculation engine: fans and blowers tested in the field by the BEE method
// ("Fans and Blowers", BEE Energy Efficiency in Electrical Utilities, chapter 5):
//
//   duct area  → gas density at the duct temperature → velocity from a pitot (or anemometer)
//   traverse   → air flow → static pressure rise → air power → fan efficiency
//
// then the yearly energy and the saving against the typical efficiency of the fan type.
// Record and result field names are the ones Report Studio and the Console overview read.
// ─────────────────────────────────────────────────────────────────────────────
import type { FanEntry } from "@/lib/store";

export const G = 9.81;               // m/s²
export const AIR_DENSITY_0C = 1.293; // kg/m³ at 0 °C and 760 mmHg (BEE 5.6)

/** Typical peak efficiency by fan type (BEE Table 5.1, "Fan efficiencies"). */
export const FAN_TYPES: Record<string, { label: string; group: string; min: number; max: number }> = {
  cf_airfoil: { group: "Centrifugal", label: "Airfoil / backward curved (inclined)", min: 79, max: 83 },
  cf_backward: { group: "Centrifugal", label: "Backward curved", min: 79, max: 83 },
  cf_modradial: { group: "Centrifugal", label: "Modified radial", min: 72, max: 79 },
  cf_radial: { group: "Centrifugal", label: "Radial", min: 69, max: 75 },
  cf_pressure: { group: "Centrifugal", label: "Pressure blower", min: 58, max: 68 },
  cf_forward: { group: "Centrifugal", label: "Forward curved", min: 60, max: 65 },
  ax_vane: { group: "Axial", label: "Vane axial", min: 78, max: 85 },
  ax_tube: { group: "Axial", label: "Tube axial", min: 67, max: 72 },
  ax_propeller: { group: "Axial", label: "Propeller", min: 45, max: 50 },
};

export type Note = { severity: "info" | "warn" | "bad"; text: string };

export type FanResult = {
  ok: boolean;
  missing: string[];
  ductIdMm: number | null;   // round duct: inside diameter
  areaM2: number | null;
  density: number | null;    // kg/m³ at the duct temperature
  velocities: number[];      // m/s, one per traverse point
  velocity: number | null;   // m/s, average
  velocityPressure: number | null; // mmWC from the average velocity
  qM3s: number | null;
  qM3h: number | null;
  dpMmwc: number | null;     // static pressure rise, discharge − suction
  airKw: number | null;      // air power
  inputKw: number | null;
  shaftKw: number | null;    // input × motor efficiency × transmission efficiency
  fanEff: number | null;     // % = air power / shaft power
  systemEff: number | null;  // % = air power / electrical input
  bench: { min: number; max: number } | null;
  benchVerdict: "below" | "within" | "above" | null;
  flowPctOfRated: number | null;
  headPctOfRated: number | null;
  motorLoadPct: number | null;
  specificKw: number | null; // kW per 1000 m³/h
  annualKwh: number | null;
  annualCost: number | null;
  targetEff: number | null;
  annualSavingKwh: number | null;
  annualSavingCost: number | null;
  notes: Note[];
  recommendations: string[];
};

const ok = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const fin = (n: number): number | null => (Number.isFinite(n) ? n : null);

/** Gas density at the duct temperature and barometric pressure (BEE 5.6): 1.293 × 273/(273+t) × Pb/760. */
export function densityAt(tempC: number, baroMmHg = 760): number {
  return AIR_DENSITY_0C * (273 / (273 + tempC)) * (baroMmHg / 760);
}

/** Velocity from a pitot reading (BEE 5.6): v = Cp × √(2 g Δp / γ), Δp in mmWC (= kg/m²). Negative readings count as 0. */
export function pitotVelocity(dpMmwc: number, density: number, cp = 1): number {
  return cp * Math.sqrt((2 * G * Math.max(0, dpMmwc)) / density);
}

export function calcFan(d: FanEntry): FanResult {
  const missing: string[] = [];
  const notes: Note[] = [];
  const recommendations: string[] = [];

  // Duct area: round from the measured periphery (minus the wall), or width × height.
  let ductIdMm: number | null = null;
  let areaM2: number | null = null;
  if (d.ductShape === "rect") {
    if (ok(d.widthMm) && ok(d.heightMm) && d.widthMm > 0 && d.heightMm > 0) areaM2 = (d.widthMm * d.heightMm) / 1e6;
    else missing.push("duct width and height");
  } else if (ok(d.peripheryMm) && d.peripheryMm > 0) {
    ductIdMm = d.peripheryMm / Math.PI - 2 * (ok(d.thicknessMm) ? d.thicknessMm : 0);
    areaM2 = ductIdMm > 0 ? (Math.PI * ductIdMm * ductIdMm) / 4 / 1e6 : null;
  } else if (ok(d.diameterMm) && d.diameterMm > 0) {
    ductIdMm = d.diameterMm;
    areaM2 = (Math.PI * ductIdMm * ductIdMm) / 4 / 1e6;
  } else missing.push("duct periphery or diameter");

  const temp = ok(d.airTemp) ? d.airTemp : null;
  if (temp === null) missing.push("air temperature in the duct");
  const density = ok(d.densityKgM3) && d.densityKgM3 > 0 ? d.densityKgM3 : temp !== null ? densityAt(temp, ok(d.baroMmHg) && d.baroMmHg > 0 ? d.baroMmHg : 760) : null;

  // Velocity: the traverse points, as velocities (anemometer) or velocity pressures (pitot).
  const readings = (d.readings ?? []).filter(ok);
  const cp = ok(d.pitotCoeff) && d.pitotCoeff > 0 ? d.pitotCoeff : 1;
  let velocities: number[] = [];
  if (d.velocityMode === "mmwc") velocities = density !== null ? readings.map((p) => pitotVelocity(p, density, cp)) : [];
  else velocities = readings.map((v) => Math.max(0, v));
  if (!readings.length) missing.push("traverse readings");
  const velocity = velocities.length ? velocities.reduce((a, v) => a + v, 0) / velocities.length : null;
  const velocityPressure = velocity !== null && density !== null ? (density * velocity * velocity) / (2 * G) : null;

  const qM3s = velocity !== null && areaM2 !== null ? velocity * areaM2 : null;
  const qM3h = qM3s !== null ? qM3s * 3600 : null;

  // Static pressure rise across the fan: discharge minus suction (suction is usually negative).
  if (!ok(d.pDischarge) && !ok(d.pSuction)) missing.push("static pressures");
  const dpMmwc = ok(d.pDischarge) || ok(d.pSuction) ? (ok(d.pDischarge) ? d.pDischarge : 0) - (ok(d.pSuction) ? d.pSuction : 0) : null;

  // Air power (kW) = Q (m³/s) × Δp (mmWC) / 102                             (BEE 5.6)
  const airKw = qM3s !== null && dpMmwc !== null ? (qM3s * dpMmwc) / 102 : null;

  const inputKw = ok(d.inputKw) && d.inputKw > 0 ? d.inputKw : null;
  if (inputKw === null) missing.push("input power");
  const motorEff = ok(d.motorEffPct) && d.motorEffPct > 0 ? d.motorEffPct : null;
  if (motorEff === null) missing.push("motor efficiency");
  const driveEff = ok(d.driveEffPct) && d.driveEffPct > 0 ? d.driveEffPct : 100;
  const shaftKw = inputKw !== null && motorEff !== null ? inputKw * (motorEff / 100) * (driveEff / 100) : null;

  // Fan efficiency = air power / power at the fan shaft × 100                 (BEE 5.6)
  const fanEff = airKw !== null && shaftKw !== null && shaftKw > 0 ? fin((airKw / shaftKw) * 100) : null;
  const systemEff = airKw !== null && inputKw !== null ? fin((airKw / inputKw) * 100) : null;

  const type = FAN_TYPES[d.fanType];
  const bench = type ? { min: type.min, max: type.max } : null;
  const benchVerdict = fanEff === null || !bench ? null : fanEff < bench.min ? "below" : fanEff > bench.max ? "above" : "within";

  const flowPctOfRated = qM3h !== null && ok(d.ratedFlowCmh) && d.ratedFlowCmh > 0 ? (qM3h / d.ratedFlowCmh) * 100 : null;
  const headPctOfRated = dpMmwc !== null && ok(d.ratedHeadMmwc) && d.ratedHeadMmwc > 0 ? (dpMmwc / d.ratedHeadMmwc) * 100 : null;
  const motorLoadPct = shaftKw !== null && ok(d.motorKw) && d.motorKw > 0 ? (inputKw! * (motorEff! / 100) / d.motorKw) * 100 : null;
  const specificKw = inputKw !== null && qM3h !== null && qM3h > 0 ? (inputKw / qM3h) * 1000 : null;

  // A year: energy, cost and the saving if the fan ran at the target efficiency.
  const hours = ok(d.hoursPerYear) && d.hoursPerYear > 0 ? d.hoursPerYear : null;
  const annualKwh = inputKw !== null && hours !== null ? inputKw * hours : null;
  const tariff = ok(d.tariff) && d.tariff > 0 ? d.tariff : null;
  const annualCost = annualKwh !== null && tariff !== null ? annualKwh * tariff : null;
  const targetEff = ok(d.targetEffPct) && d.targetEffPct > 0 ? d.targetEffPct : bench ? bench.min : null;
  const annualSavingKwh = annualKwh !== null && fanEff !== null && targetEff !== null && fanEff > 0 && fanEff < targetEff ? annualKwh * (1 - fanEff / targetEff) : annualKwh !== null && fanEff !== null && targetEff !== null ? 0 : null;
  const annualSavingCost = annualSavingKwh !== null && tariff !== null ? annualSavingKwh * tariff : null;

  // Checks on the readings.
  if (fanEff !== null && fanEff > 100) notes.push({ severity: "bad", text: "Fan efficiency is over 100 %: check the traverse, the pressures and the input power." });
  if (d.velocityMode === "mmwc" && readings.some((p) => p < 0)) notes.push({ severity: "warn", text: "Some velocity pressures are negative (taken as 0): check the pitot tube is facing the flow." });
  if (readings.length > 0 && readings.length < 6) notes.push({ severity: "info", text: "Fewer than 6 traverse points: BEE asks for a full traverse across the duct for a reliable average." });
  if (velocity !== null && (velocity < 3 || velocity > 30)) notes.push({ severity: "warn", text: `Average velocity ${velocity.toFixed(1)} m/s is unusual for a fan duct: check the units of the readings.` });
  if (dpMmwc !== null && dpMmwc <= 0) notes.push({ severity: "bad", text: "The pressure rise is zero or negative: the discharge pressure should be above the suction pressure." });

  // Energy saving ideas (BEE 5.8).
  if (ok(d.damperPct) && d.damperPct < 80) recommendations.push(`The damper is only ${Math.round(d.damperPct)} % open: control the flow by speed (VFD) instead of throttling.`);
  if (benchVerdict === "below") recommendations.push(`Fan efficiency is below the typical ${bench!.min}–${bench!.max} % for this type: check the impeller (wear, deposits, clearance) and the inlet and outlet ducting, or replace with an efficient fan sized to the duty.`);
  if (flowPctOfRated !== null && flowPctOfRated < 60) recommendations.push(`The fan delivers only ${Math.round(flowPctOfRated)} % of its rated flow: it looks oversized for the duty; a smaller impeller, lower speed or a right-sized fan would save power.`);
  if ((d.coupling ?? "").toLowerCase().includes("belt")) recommendations.push("Belt drive: keep the belts tensioned and consider cogged or flat belts (a few per cent less transmission loss).");
  if (motorLoadPct !== null && motorLoadPct < 50) recommendations.push(`The motor runs at about ${Math.round(motorLoadPct)} % load: a smaller, efficient (IE3) motor would run better.`);

  return {
    ok: missing.length === 0 && fanEff !== null,
    missing,
    ductIdMm, areaM2, density, velocities, velocity, velocityPressure, qM3s, qM3h, dpMmwc, airKw, inputKw, shaftKw, fanEff, systemEff,
    bench, benchVerdict, flowPctOfRated, headPctOfRated, motorLoadPct, specificKw,
    annualKwh, annualCost, targetEff, annualSavingKwh, annualSavingCost, notes, recommendations,
  };
}
