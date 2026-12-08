// Makes the PDF and Excel from two sample fans without a browser (a quick check of the report code).
// Run: npx tsx scripts/report-check.ts <out dir>
import fs from "node:fs";
import path from "node:path";
import { buildPdf } from "../lib/fan-pdf";
import { workbookBytes } from "../lib/fan-excel";
import { blankFan, type FanEntry } from "../lib/store";

const out = process.argv[2] || ".";
const id: FanEntry = { ...blankFan("check"), tag: "Boiler ID fan", service: "Boiler ID fan", fanType: "cf_backward", coupling: "Belt", driveEffPct: 95, ratedFlowCmh: 9000, ratedHeadMmwc: 250, motorKw: 37,
  ductShape: "round", peripheryMm: 1570, thicknessMm: 3, airTemp: 142, velocityMode: "mmwc", pitotCoeff: 1, readings: [9.8, 10.4, 11.1, 10.9, 10.2, 9.6, 9.9, 10.7, 11.3, 10.8, 10.1, 9.5],
  pDischarge: 145, pSuction: -55, inputKw: 22.5, motorEffPct: 93, damperPct: 60, hoursPerYear: 7200, tariff: 8, observation: "Outlet damper throttled to 60 %; belts slack." };
const sc: FanEntry = { ...blankFan("check"), tag: "Scrubber blower", fanType: "cf_radial", ductShape: "rect", widthMm: 800, heightMm: 600, airTemp: 35, velocityMode: "ms",
  readings: [8.2, 8.9, 9.4, 9.1, 8.6, 8.0], pDischarge: 90, pSuction: -30, inputKw: 11.2, motorEffPct: 91, damperPct: 100, hoursPerYear: 7200, tariff: 8 };
const profile = { id: "p", companyName: "Demo Textiles Pvt. Ltd.", area: "Sachin GIDC", district: "Surat", state: "Gujarat", pincode: "394230", overallConsumption: "", updatedAt: "" };
(async () => {
  fs.writeFileSync(path.join(out, "fans.pdf"), await buildPdf(profile, [id, sc], "Test Engineer", null));
  fs.writeFileSync(path.join(out, "fans.xlsx"), workbookBytes(profile, [id, sc], "Test Engineer"));
  console.log("written to", out);
})();
