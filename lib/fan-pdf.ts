import { stampPdf } from "./ares/watermark";
// PDF report: a summary of all fans, then for each the fan, the duct and traverse, pressures and
// power, flow, air power and efficiency against the typical range, energy audit, photos and
// recommendations.
// jsPDF + autoTable, made on the device (works offline).
import { jsPDF } from "jspdf";
import autoTable, { type RowInput } from "jspdf-autotable";
import type { CompanyProfile, FanEntry } from "@/lib/store";
import { calcFan, FAN_TYPES } from "@/lib/fan-calc";
import { keyFigures, loadPhoto, nameplateBlock, photoPair } from "@/lib/pdf-layout";

/** Marks efficiency, specific heat, savings (lib/pdf-layout.ts): one look for the result. */
const markKey = keyFigures(/^fan efficiency|^kw per 1000/i);
const space = (doc: jsPDF) => (y: number, need: number) => { if (y + need > 282) { doc.addPage(); return 26; } return y; };

const W = 210, M = 14, CW = W - 2 * M;
type RGB = [number, number, number];
const VIOLET: RGB = [43, 38, 68], INK: RGB = [0, 0, 0], MUTED: RGB = [100, 100, 100], GOOD: RGB = [11, 122, 69], WARN: RGB = [154, 82, 0];

/** jsPDF's built-in fonts have no ₹, η, ² etc.: write them out. */
export function safe(s: string): string {
  return s.replace(/₹\s?/g, "Rs ").replace(/η/g, "eff.").replace(/²/g, "2").replace(/³/g, "3").replace(/°/g, " deg ").replace(/±/g, "+/-").replace(/≈/g, "~")
    .replace(/[–—−]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, "...").replace(/×/g, "x").replace(/·/g, "-").replace(/→/g, "->")
    .replace(/[^\x20-\x7E\n]/g, "");
}
const f = (v: number | null | undefined, d = 1, unit = "") => (v === null || v === undefined || !Number.isFinite(v) ? "-" : `${v.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d })}${unit ? ` ${unit}` : ""}`);
const lastY = (doc: jsPDF) => (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 30;
const rs = (v: number | null) => (v === null ? "-" : `Rs ${Math.round(v).toLocaleString("en-IN")}`);

function header(doc: jsPDF, title: string, sub: string) {
  doc.setFillColor(...VIOLET);
  doc.rect(0, 0, W, 18, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold"); doc.setFontSize(12);
  doc.text(safe(title), M, 11.5);
  doc.setFont("helvetica", "normal"); doc.setFontSize(8);
  doc.text(safe(sub), W - M, 11.5, { align: "right" });
  doc.setTextColor(...INK);
}

function h2(doc: jsPDF, text: string, y: number) {
  if (y > 265) { doc.addPage(); y = 26; }
  doc.setFont("helvetica", "bold"); doc.setFontSize(10.5); doc.setTextColor(...VIOLET);
  doc.text(safe(text), M, y);
  doc.setTextColor(...INK);
  return y + 2;
}

function kv(doc: jsPDF, rows: [string, string][], y: number, left = M, width = CW) {
  const body: RowInput[] = [];
  const two = width > 150; // two pairs a row with the full width, one beside a photo
  for (let i = 0; i < rows.length; i += two ? 2 : 1) {
    const a = rows[i], b = two ? rows[i + 1] : undefined;
    body.push(two ? [safe(a[0]), safe(a[1]), b ? safe(b[0]) : "", b ? safe(b[1]) : ""] : [safe(a[0]), safe(a[1])]);
  }
  autoTable(doc, {
    startY: y, margin: { left, right: W - left - width }, theme: "plain", body,
    styles: { fontSize: 8, cellPadding: 1.2, textColor: INK },
    columnStyles: two
      ? { 0: { textColor: MUTED, cellWidth: 45 }, 1: { fontStyle: "bold", cellWidth: width / 2 - 45 }, 2: { textColor: MUTED, cellWidth: 45 }, 3: { fontStyle: "bold" } }
      : { 0: { textColor: MUTED, cellWidth: Math.min(45, width * 0.45) }, 1: { fontStyle: "bold" } },
    didParseCell: markKey,
  });
  return lastY(doc) + 5;
}

export async function buildPdf(profile: CompanyProfile | null, list: FanEntry[], engineer: string, token: string | null): Promise<Uint8Array> {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const company = profile?.companyName || "Plant";
  const date = new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  const rows = list.map((d) => ({ d, r: calcFan(d) }));

  header(doc, "Fan Performance Report", `AR Energy Services - ${date}`);
  doc.setFont("helvetica", "bold"); doc.setFontSize(16);
  doc.text(safe(company), M, 32);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(...MUTED);
  doc.text(safe([profile?.area, profile?.district, profile?.state, profile?.pincode].filter(Boolean).join(", ")), M, 38);
  doc.text(safe(`Auditing engineer: ${engineer}`), M, 43);
  doc.setTextColor(...INK);
  doc.setFontSize(8.5);
  doc.text(doc.splitTextToSize(safe("Method: BEE \"Energy Efficiency in Electrical Utilities\", chapter 5 (Fans and Blowers): the duct is traversed with a pitot tube or anemometer at the gas temperature to give the flow; the static pressures on both sides give the pressure rise; air power = flow x pressure rise / 102; fan efficiency = air power / (input power x motor and drive efficiency), compared with the typical range for the fan type."), CW), M, 51);

  const kwh = rows.reduce((s, x) => s + (x.r.annualKwh ?? 0), 0);
  const save = rows.reduce((s, x) => s + (x.r.annualSavingKwh ?? 0), 0);
  const saveCost = rows.reduce((s, x) => s + (x.r.annualSavingCost ?? 0), 0);
  const kw = rows.reduce((s, x) => s + (x.r.inputKw ?? 0), 0);
  let y = kv(doc, [
    ["Fans", String(list.length)], ["Input power, all fans", f(kw, 1, "kW")],
    ["Energy a year", f(kwh, 0, "kWh")], ["Possible saving a year", `${f(save, 0, "kWh")}${saveCost ? ` (${rs(saveCost)})` : ""}`],
  ], 66);

  autoTable(doc, {
    startY: y, margin: { left: M, right: M }, theme: "grid",
    head: [["Fan", "Type", "Flow m3/h", "Rise mmWC", "Input kW", "Air kW", "Eff. %", "Typical %", "kW/1000 m3/h"]],
    body: rows.map(({ d, r }) => [safe(d.tag), safe(FAN_TYPES[d.fanType]?.label ?? "-"), f(r.qM3h, 0), f(r.dpMmwc, 0), f(r.inputKw, 1), f(r.airKw, 2), f(r.fanEff, 1), r.bench ? `${r.bench.min}-${r.bench.max}` : "-", f(r.specificKw, 3)]),
    headStyles: { fillColor: VIOLET, fontSize: 7.5 }, styles: { fontSize: 7.5, cellPadding: 1.3, halign: "right" }, columnStyles: { 0: { halign: "left", fontStyle: "bold" }, 1: { halign: "left" } },
    didParseCell: (c) => {
      markKey(c);
      if (c.section !== "body" || c.column.index !== 6) return;
      const v = rows[c.row.index]?.r.benchVerdict;
      if (v === "below") c.cell.styles.textColor = [185, 28, 28]; else if (v) c.cell.styles.textColor = GOOD;
    },
  });

  for (const { d, r } of rows) {
    doc.addPage();
    header(doc, `Fan ${d.tag}`, safe(company));
    y = 26;
    y = h2(doc, "The fan", y);
    const nameplate = await loadPhoto(d.nameplatePhoto, token);
    const general: [string, string][] = [
      ["Type", FAN_TYPES[d.fanType]?.label ?? "-"], ["Serves", d.service || "-"],
      ["Location", d.location || "-"], ["Make / impeller", `${d.make || "-"} / ${d.fanMaterial || "-"}`],
      ["Drive / starter", `${d.coupling || "-"} / ${d.drive || "-"}`], ["Rated flow / pressure", `${f(d.ratedFlowCmh ?? null, 0, "m3/h")} / ${f(d.ratedHeadMmwc ?? null, 0, "mmWC")}`],
      ["Motor / rated speed", `${f(d.motorKw ?? null, 1, "kW")} / ${f(d.ratedSpeedRpm ?? null, 0, "rpm")}`], ["Test", d.testDate || "-"],
    ];
    y = nameplateBlock(doc, y, { x: M, w: CW, photoW: 52, maxH: 70, ensureSpace: space(doc) }, nameplate, (left, width, yy) => kv(doc, general, yy, left, width));

    y = h2(doc, "Measurements and results", y);
    const duct = d.ductShape === "rect" ? `${f(d.widthMm ?? null, 0)} x ${f(d.heightMm ?? null, 0)} mm (rectangular)` : `inside dia. ${f(r.ductIdMm, 0, "mm")} (round)`;
    const body: [string, string][] = [
      ["Duct at the measuring point", duct], ["Duct area", f(r.areaM2, 4, "m2")],
      ["Gas temperature / density", `${f(d.airTemp ?? null, 1, "deg C")} / ${f(r.density, 3, "kg/m3")}`],
      ["Traverse", `${r.velocities.length} points, ${d.velocityMode === "mmwc" ? `pitot (Cp ${f(d.pitotCoeff ?? 1, 2)})` : "anemometer"}`],
      ["Average velocity", f(r.velocity, 2, "m/s")], ["Air flow", `${f(r.qM3h, 0, "m3/h")} (${f(r.qM3s, 3, "m3/s")})`],
      ["Suction / discharge static pressure", `${f(d.pSuction ?? null, 1)} / ${f(d.pDischarge ?? null, 1)} mmWC`], ["Static pressure rise", f(r.dpMmwc, 1, "mmWC")],
      ["Input power", f(r.inputKw, 2, "kW")], ["Motor / drive efficiency", `${f(d.motorEffPct ?? null, 1, "%")} / ${f(d.driveEffPct ?? 100, 0, "%")}`],
      ["Air power", f(r.airKw, 2, "kW")], ["Shaft power", f(r.shaftKw, 2, "kW")],
      ["Flow / pressure against rated", `${f(r.flowPctOfRated, 0, "%")} / ${f(r.headPctOfRated, 0, "%")}`], ["Damper / vane open", f(d.damperPct ?? null, 0, "%")],
      ["kW per 1000 m3/h", f(r.specificKw, 3)],
      ["System efficiency (air power / input)", f(r.systemEff, 1, "%")],
      ["Fan efficiency", f(r.fanEff, 1, "%")],
      ["Typical for this type", r.bench ? `${r.bench.min}-${r.bench.max} %` : "-"],
    ];
    autoTable(doc, {
      startY: y, margin: { left: M, right: M }, theme: "grid", head: [["Parameter", "Value"]], body: body.map(([a, b]) => [safe(a), safe(b)]),
      headStyles: { fillColor: VIOLET, fontSize: 8.5 }, styles: { fontSize: 8, cellPadding: 1.3 }, columnStyles: { 1: { halign: "right", cellWidth: 70 } },
      didParseCell: (c) => { markKey(c); if (c.section === "body" && c.row.index >= body.length - 2) c.cell.styles.fontStyle = "bold"; },
    });
    y = lastY(doc) + 5;

    if (r.velocities.length) {
      y = h2(doc, "Traverse readings", y);
      const unit = d.velocityMode === "mmwc" ? "mmWC" : "m/s";
      const pts = (d.readings ?? []).map((v, i) => [String(i + 1), f(v, 2), f(r.velocities[i] ?? null, 2)]);
      autoTable(doc, {
        startY: y, margin: { left: M, right: W - M - 100 }, theme: "grid", head: [["Point", `Reading (${unit})`, "Velocity (m/s)"]], body: pts,
        headStyles: { fillColor: VIOLET, fontSize: 7.5 }, styles: { fontSize: 7.5, cellPadding: 1, halign: "right" },
      });
      y = lastY(doc) + 5;
    }

    y = h2(doc, "Energy audit, a year", y);
    y = kv(doc, [
      ["Running hours", f(d.hoursPerYear ?? null, 0, "h")], ["Electricity", f(r.annualKwh, 0, "kWh")],
      ["Cost", rs(r.annualCost)], [`Saving at ${f(r.targetEff, 0, "%")}`, `${f(r.annualSavingKwh, 0, "kWh")} (${rs(r.annualSavingCost)})`],
    ], y);

    // thermal image and the fan's normal photo side by side under one caption
    const [thermal, fanPic] = await Promise.all([loadPhoto(d.thermalPhoto, token), loadPhoto(d.blowerPhoto, token)]);
    if (thermal || fanPic) {
      y = space(doc)(y, 80);
      y = h2(doc, thermal ? "Thermal image" : "Photo", y) + 2;
      y = photoPair(doc, y, { x: M, w: CW, h: 62, caption: thermal ? safe(`${d.tag}${d.thermalImageNo ? `  -  thermal image no. ${d.thermalImageNo}` : ""}`) : null, ensureSpace: space(doc) },
        { title: "Thermal image", photo: thermal },
        { title: thermal ? "Reference photo" : "Fan", photo: fanPic }) + 2;
    }

    const notes = [...r.recommendations.map((x) => ({ x, c: GOOD })), ...r.notes.filter((n) => n.severity !== "info").map((n) => ({ x: n.text, c: WARN }))];
    if (d.observation) notes.unshift({ x: `Observation: ${d.observation}`, c: INK });
    if (notes.length) {
      y = h2(doc, "Observations and recommendations", y);
      doc.setFontSize(8.5);
      for (const n of notes) {
        const lines = doc.splitTextToSize(safe(`- ${n.x}`), CW);
        if (y + lines.length * 4 > 285) { doc.addPage(); y = 26; }
        doc.setTextColor(...n.c); doc.text(lines, M, y + 3); y += lines.length * 4 + 1.5;
      }
      doc.setTextColor(...INK);
    }
  }

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i); doc.setFontSize(7.5); doc.setTextColor(...MUTED);
    doc.text(`Fan Flow - AR Energy Services - page ${i} of ${pages}`, W / 2, 292, { align: "center" });
  }
  stampPdf(doc, "Fan report"); // hidden watermark (lib/ares/watermark.ts)
  return new Uint8Array(doc.output("arraybuffer"));
}
