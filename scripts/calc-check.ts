// Checks lib/fan-calc.ts on worked numbers (the BEE formulas, worked by hand below).
// Run: npx tsx scripts/calc-check.ts
import { calcFan, densityAt, pitotVelocity } from "../lib/fan-calc";
import { blankFan, type FanEntry } from "../lib/store";

let failed = 0;
function check(name: string, got: number | null | undefined, want: number, tolPct: number) {
  const ok = got !== null && got !== undefined && Math.abs(got - want) <= Math.abs(want) * tolPct / 100;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name.padEnd(44)} want=${want}  app=${got === null || got === undefined ? "—" : +got.toFixed(4)}`);
}

// Density: 1.293 × 273 / (273 + 30) = 1.16497 kg/m³ at 760 mmHg
check("Density at 30 °C (kg/m³)", densityAt(30), 1.16497, 0.01);
// Pitot: √(2 × 9.81 × 10 / 1.16497) = 12.9774 m/s
check("Pitot velocity, 10 mmWC at 30 °C (m/s)", pitotVelocity(10, densityAt(30)), 12.9774, 0.01);

// Round duct: periphery 1570 mm, wall 3 mm → D = 499.75 − 6 = 493.75 mm, A = 0.19147 m²
// Velocity readings (m/s) average 10 → Q = 1.9147 m³/s = 6893 m³/h
// Δp = 145 − (−55) = 200 mmWC → air power = 1.9147 × 200 / 102 = 3.7543 kW
// Shaft = 6 × 0.9 = 5.4 kW → fan efficiency 69.52 %, system 62.57 %
const fan: FanEntry = { ...blankFan("check"), tag: "Test fan", fanType: "cf_backward", ductShape: "round", peripheryMm: 1570, thicknessMm: 3,
  airTemp: 30, velocityMode: "ms", readings: [9, 10, 11, 10], pDischarge: 145, pSuction: -55, inputKw: 6, motorEffPct: 90, driveEffPct: 100,
  hoursPerYear: 8000, tariff: 8, damperPct: 60 };
const r = calcFan(fan);
const D = 1570 / Math.PI - 6, A = Math.PI * D * D / 4 / 1e6;
check("Duct area (m²)", r.areaM2, A, 0.01);
check("Flow (m³/h)", r.qM3h, A * 10 * 3600, 0.01);
check("Pressure rise (mmWC)", r.dpMmwc, 200, 0.01);
check("Air power (kW)", r.airKw, (A * 10 * 200) / 102, 0.01);
check("Fan efficiency (%)", r.fanEff, ((A * 10 * 200) / 102 / 5.4) * 100, 0.01);
check("System efficiency (%)", r.systemEff, ((A * 10 * 200) / 102 / 6) * 100, 0.01);
check("Energy a year (kWh)", r.annualKwh, 48000, 0.01);
// Below the typical 79 % → saving = 48000 × (1 − eff/79)
check("Saving a year (kWh)", r.annualSavingKwh, 48000 * (1 - r.fanEff! / 79), 0.01);
console.log(r.recommendations.some((t) => t.includes("damper")) ? "PASS  damper below 80 % is flagged" : (failed++, "FAIL  damper below 80 % is flagged"));

// Rectangular duct with pitot readings
const rect = calcFan({ ...fan, ductShape: "rect", widthMm: 800, heightMm: 600, velocityMode: "mmwc", pitotCoeff: 1, readings: [10, 10] });
check("Rect duct flow, pitot 10 mmWC (m³/h)", rect.qM3h, 0.48 * 12.9774 * 3600, 0.01);

console.log(failed ? `\n${failed} check(s) FAILED` : "\nAll checks pass.");
process.exit(failed ? 1 : 0);
