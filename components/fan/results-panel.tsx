"use client";
// Live results for one fan, worked out by lib/fan-calc.ts as the readings are entered.
import { AlertTriangle, CheckCircle2, Info, Lightbulb } from "lucide-react";
import type { FanResult } from "@/lib/fan-calc";
import { fmt } from "@/components/fan/fields";
import { cn } from "@/lib/utils";

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <span className="text-neutral-600">{label}</span>
      <span className={cn("text-right tabular-nums", strong ? "font-semibold text-black" : "text-neutral-900")}>{value}</span>
    </div>
  );
}

function Big({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-2xl bg-[#0b4a22]/[0.04] p-3">
      <p className="text-xs font-medium text-neutral-600">{label}</p>
      <p className="mt-0.5 text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
      {sub && <p className="text-xs text-neutral-500">{sub}</p>}
    </div>
  );
}

export function VerdictPill({ r }: { r: FanResult }) {
  if (!r.benchVerdict || !r.bench) return null;
  const cls = r.benchVerdict === "below" ? "bg-red-600 text-white" : r.benchVerdict === "within" ? "bg-amber-500 text-black" : "bg-green-600 text-white";
  const text = r.benchVerdict === "below" ? "Below typical" : r.benchVerdict === "within" ? "Within typical range" : "Above typical";
  return <span className={cn("inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold", cls)}>{text}</span>;
}

const rs = (v: number | null) => (v === null ? "—" : `₹ ${Math.round(v).toLocaleString("en-IN")}`);

export function ResultsPanel({ r }: { r: FanResult }) {
  return (
    <div className="space-y-4">
      <div className="rounded-[20px] bg-[#0f2a1a] p-5 text-white">
        <p className="text-xs font-medium uppercase tracking-wide text-white/70">Fan efficiency (static)</p>
        <p className="mt-1 text-4xl font-semibold tracking-tight tabular-nums">{fmt(r.fanEff, 1, "%")}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-white/80">
          <VerdictPill r={r} />
          {r.bench && <span>typical {r.bench.min}–{r.bench.max} %</span>}
          {r.systemEff !== null && <span>· system {fmt(r.systemEff, 1, "%")}</span>}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Big label="Air flow" value={fmt(r.qM3h, 0, "m³/h")} sub={r.qM3s !== null ? `${fmt(r.qM3s, 3)} m³/s` : undefined} />
        <Big label="Pressure rise" value={fmt(r.dpMmwc, 1, "mmWC")} sub={r.headPctOfRated !== null ? `${fmt(r.headPctOfRated, 0)} % of rated` : undefined} />
        <Big label="Air power" value={fmt(r.airKw, 2, "kW")} sub={r.shaftKw !== null ? `shaft ${fmt(r.shaftKw, 2)} kW` : undefined} />
        <Big label="Specific power" value={fmt(r.specificKw, 3, "kW")} sub="per 1000 m³/h" />
      </div>

      <div className="rounded-[20px] border border-black/[0.08] bg-white p-4">
        <p className="text-sm font-semibold">Duct and traverse</p>
        <div className="mt-1 divide-y divide-black/[0.06]">
          {r.ductIdMm !== null && <Row label="Duct inside diameter" value={fmt(r.ductIdMm, 0, "mm")} />}
          <Row label="Duct area" value={fmt(r.areaM2, 4, "m²")} />
          <Row label="Gas density" value={fmt(r.density, 3, "kg/m³")} />
          <Row label="Traverse points" value={String(r.velocities.length || "—")} />
          <Row label="Average velocity" value={fmt(r.velocity, 2, "m/s")} strong />
          <Row label="Velocity pressure (from the average)" value={fmt(r.velocityPressure, 2, "mmWC")} />
          <Row label="Flow against rated" value={fmt(r.flowPctOfRated, 0, "%")} />
          <Row label="Motor load" value={fmt(r.motorLoadPct, 0, "%")} />
        </div>
      </div>

      <div className="rounded-[20px] border border-black/[0.08] bg-white p-4">
        <p className="text-sm font-semibold">Energy audit, a year</p>
        <div className="mt-1 divide-y divide-black/[0.06]">
          <Row label="Electricity" value={fmt(r.annualKwh, 0, "kWh")} />
          <Row label="Cost" value={rs(r.annualCost)} />
          <Row label={`Saving at ${r.targetEff !== null ? `${fmt(r.targetEff, 0)} %` : "target"} efficiency`} value={r.annualSavingKwh !== null ? `${fmt(r.annualSavingKwh, 0, "kWh")} · ${rs(r.annualSavingCost)}` : "—"} strong />
        </div>
      </div>

      {r.notes.length > 0 && (
        <ul className="space-y-2">
          {r.notes.map((nt, i) => (
            <li key={i} className={cn("flex gap-2 rounded-2xl px-3 py-2.5 text-[13px]",
              nt.severity === "info" ? "bg-[#0b4a22]/[0.04] text-neutral-700" : nt.severity === "warn" ? "bg-amber-500/10 text-amber-900" : "bg-red-500/10 text-red-900")}>
              {nt.severity === "info" ? <Info className="mt-0.5 size-4 shrink-0" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0" />}
              <span>{nt.text}</span>
            </li>
          ))}
        </ul>
      )}

      {r.recommendations.length > 0 && (
        <div className="rounded-[20px] border border-green-700/20 bg-green-700/[0.06] p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-green-900"><Lightbulb className="size-4" /> Energy saving</p>
          <ul className="mt-2 space-y-1.5 text-[13px] text-green-950">
            {r.recommendations.map((t, i) => <li key={i} className="flex gap-2"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-green-700" /><span>{t}</span></li>)}
          </ul>
        </div>
      )}
    </div>
  );
}
