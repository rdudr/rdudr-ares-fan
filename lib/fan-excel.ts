// Excel workbook: company, one row per fan with every reading and every result, and every traverse point.
import * as XLSX from "xlsx";
import type { CompanyProfile, FanEntry } from "@/lib/store";
import { calcFan, FAN_TYPES } from "@/lib/fan-calc";

export const FAN_FORMAT = "Fan Flow v1";
const r2 = (v: number | null | undefined, d = 2) => (v === null || v === undefined || !Number.isFinite(v) ? "" : Number(v.toFixed(d)));

/** One row per fan: the columns of the "Fans" sheet (also used by the reporting tool). */
export function fanRows(list: FanEntry[]) {
  return list.map((d) => {
    const r = calcFan(d);
    return {
      Fan: d.tag, Serves: d.service ?? "", Location: d.location ?? "", Type: FAN_TYPES[d.fanType]?.label ?? d.fanType, Make: d.make ?? "",
      Drive: d.coupling ?? "", Starter: d.drive ?? "", Material: d.fanMaterial ?? "", "Test date": d.testDate ?? "",
      "Rated flow (m³/h)": d.ratedFlowCmh ?? "", "Rated pressure (mmWC)": d.ratedHeadMmwc ?? "", "Rated speed (rpm)": d.ratedSpeedRpm ?? "", "Motor (kW)": d.motorKw ?? "",
      Duct: d.ductShape === "rect" ? "rectangular" : "round", "Periphery (mm)": d.peripheryMm ?? "", "Wall (mm)": d.thicknessMm ?? "", "Diameter (mm)": d.diameterMm ?? "",
      "Width (mm)": d.widthMm ?? "", "Height (mm)": d.heightMm ?? "", "Inside dia. (mm)": r2(r.ductIdMm, 0), "Area (m²)": r2(r.areaM2, 4),
      "Gas temp (°C)": d.airTemp ?? "", "Barometric (mmHg)": d.baroMmHg ?? "", "Density (kg/m³)": r2(r.density, 4),
      Readings: d.velocityMode === "mmwc" ? "pitot, mmWC" : "velocity, m/s", "Pitot Cp": d.pitotCoeff ?? "", Points: r.velocities.length,
      "Velocity (m/s)": r2(r.velocity, 2), "Velocity pressure (mmWC)": r2(r.velocityPressure, 2), "Flow (m³/s)": r2(r.qM3s, 3), "Flow (m³/h)": r2(r.qM3h, 0),
      "Suction SP (mmWC)": d.pSuction ?? "", "Discharge SP (mmWC)": d.pDischarge ?? "", "Pressure rise (mmWC)": r2(r.dpMmwc, 1),
      "Input (kW)": d.inputKw ?? "", "Motor eff (%)": d.motorEffPct ?? "", "Drive eff (%)": d.driveEffPct ?? "", "Speed (rpm)": d.speedRpm ?? "", "Frequency (Hz)": d.frequencyHz ?? "", "Damper open (%)": d.damperPct ?? "",
      "Air power (kW)": r2(r.airKw, 2), "Shaft power (kW)": r2(r.shaftKw, 2), "Fan efficiency (%)": r2(r.fanEff, 1), "System efficiency (%)": r2(r.systemEff, 1),
      "Typical min (%)": r.bench?.min ?? "", "Typical max (%)": r.bench?.max ?? "", "Flow vs rated (%)": r2(r.flowPctOfRated, 0), "Pressure vs rated (%)": r2(r.headPctOfRated, 0),
      "Motor load (%)": r2(r.motorLoadPct, 0), "kW per 1000 m³/h": r2(r.specificKw, 3),
      "Hours a year": d.hoursPerYear ?? "", "Tariff (₹/kWh)": d.tariff ?? "", "Energy a year (kWh)": r2(r.annualKwh, 0), "Cost a year (₹)": r2(r.annualCost, 0),
      "Target efficiency (%)": r2(r.targetEff, 1), "Saving a year (kWh)": r2(r.annualSavingKwh, 0), "Saving a year (₹)": r2(r.annualSavingCost, 0),
      Observation: d.observation ?? "", "Thermal image no.": d.thermalImageNo ?? "", "Recorded by": d.recordedBy ?? "", Recommendations: r.recommendations.join(" | "),
    };
  });
}

export function buildWorkbook(profile: CompanyProfile | null, list: FanEntry[], engineer: string): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ["Fan Flow — Fan and blower performance"],
    ["Format", FAN_FORMAT],
    ["Company", profile?.companyName ?? ""],
    ["Plant area", profile?.area ?? ""],
    ["District", profile?.district ?? ""],
    ["State", profile?.state ?? ""],
    ["Pincode", profile?.pincode ?? ""],
    ["Engineer", engineer],
    ["Generated", new Date().toLocaleString("en-IN")],
  ]), "Company");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(fanRows(list)), "Fans");
  const pts: (string | number)[][] = [["Fan", "Point", "Reading", "Unit", "Velocity (m/s)"]];
  for (const d of list) {
    const r = calcFan(d);
    (d.readings ?? []).forEach((v, i) => pts.push([d.tag, i + 1, v, d.velocityMode === "mmwc" ? "mmWC" : "m/s", r2(r.velocities[i], 2) as number]));
  }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(pts), "Traverse");
  return wb;
}

export function workbookBytes(profile: CompanyProfile | null, list: FanEntry[], engineer: string): Uint8Array {
  return new Uint8Array(XLSX.write(buildWorkbook(profile, list, engineer), { type: "array", bookType: "xlsx" }) as ArrayBuffer);
}
