"use client";
// Overview: every fan of this plant, its flow, pressure rise and efficiency, and the yearly totals.
import Link from "next/link";
import { useMemo } from "react";
import { ArrowRight, FileDown, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { KpiCard } from "@/components/dashboard/kpi-card";
import { useAppStore } from "@/lib/store";
import { calcFan, FAN_TYPES } from "@/lib/fan-calc";
import { fmt } from "@/components/fan/fields";
import { VerdictPill } from "@/components/fan/results-panel";

export default function DashboardPage() {
  const profile = useAppStore((s) => s.profile);
  const list = useAppStore((s) => s.fans);
  const rows = useMemo(() => list.map((d) => ({ d, r: calcFan(d) })), [list]);

  const kwh = rows.reduce((s, x) => s + (x.r.annualKwh ?? 0), 0);
  const cost = rows.reduce((s, x) => s + (x.r.annualCost ?? 0), 0);
  const saveKwh = rows.reduce((s, x) => s + (x.r.annualSavingKwh ?? 0), 0);
  const saveCost = rows.reduce((s, x) => s + (x.r.annualSavingCost ?? 0), 0);
  const kw = rows.reduce((s, x) => s + (x.r.inputKw ?? 0), 0);
  const effs = rows.filter((x) => x.r.fanEff !== null);
  const avgEff = effs.length ? effs.reduce((s, x) => s + x.r.fanEff!, 0) / effs.length : null;
  const below = rows.filter((x) => x.r.benchVerdict === "below").length;
  const damper = rows.filter((x) => x.d.damperPct != null && x.d.damperPct < 80).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.03em]">Fan efficiency</h1>
          <p className="text-sm text-neutral-600">{profile?.companyName ? `${profile.companyName}${profile.area ? ` · ${profile.area}` : ""}` : "Add the company details on the Company page."}</p>
        </div>
        <div className="flex gap-2">
          <Button asChild><Link href="/fans"><Plus /> Fans</Link></Button>
          <Button asChild variant="secondary"><Link href="/report"><FileDown /> Report</Link></Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Fans" value={String(list.length)} hint={`${effs.length} with efficiency · ${rows.filter((x) => x.d.thermalPhoto).length} thermal images`} />
        <KpiCard label="Average efficiency" value={fmt(avgEff, 1, "%")} hint={kw ? `${fmt(kw, 1)} kW input` : "Air power / shaft power"} />
        <KpiCard label="Energy a year" value={fmt(kwh || null, 0, "kWh")} hint={cost ? `₹ ${Math.round(cost).toLocaleString("en-IN")}` : "Add the running hours and tariff"} />
        <KpiCard label="Possible saving" value={saveCost ? `₹ ${Math.round(saveCost).toLocaleString("en-IN")}` : fmt(saveKwh || null, 0, "kWh")} hint={saveCost ? `${Math.round(saveKwh).toLocaleString("en-IN")} kWh a year` : "At the target efficiency"} />
      </div>

      {(below > 0 || damper > 0) && (
        <p className="rounded-2xl bg-amber-500/10 px-4 py-3 text-sm text-amber-900">
          {below > 0 && `${below} fan${below > 1 ? "s are" : " is"} below the typical efficiency for the type. `}
          {damper > 0 && `${damper} fan${damper > 1 ? "s run" : " runs"} with the damper less than 80 % open: speed control would save power.`}
        </p>
      )}

      <section className="overflow-hidden rounded-[20px] border border-black/[0.08] bg-white">
        <div className="flex items-center justify-between px-4 py-3">
          <h2 className="font-semibold">All fans</h2>
          <Link href="/fans" className="flex items-center gap-1 text-sm font-semibold text-black/70 hover:text-black">Open <ArrowRight className="size-4" /></Link>
        </div>
        {rows.length === 0 ? <p className="px-4 pb-5 text-sm text-neutral-600">No fans yet.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm tabular-nums">
              <thead className="bg-[#0b4a22]/[0.03] text-left text-xs text-neutral-600">
                <tr>{["Fan", "Type", "Flow", "Pressure rise", "Input", "η", "Typical", "kW/1000 m³/h", "Energy a year", "Saving"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr>
              </thead>
              <tbody>
                {rows.map(({ d, r }) => (
                  <tr key={d.id} className="border-t border-black/[0.06]">
                    <td className="px-3 py-2 font-semibold">{d.tag}</td>
                    <td className="px-3 py-2">{FAN_TYPES[d.fanType]?.label ?? "—"}</td>
                    <td className="px-3 py-2">{fmt(r.qM3h, 0, "m³/h")}</td>
                    <td className="px-3 py-2">{fmt(r.dpMmwc, 0, "mmWC")}</td>
                    <td className="px-3 py-2">{fmt(r.inputKw, 1, "kW")}</td>
                    <td className="px-3 py-2 font-semibold">{fmt(r.fanEff, 1, "%")}</td>
                    <td className="px-3 py-2"><VerdictPill r={r} /></td>
                    <td className="px-3 py-2">{fmt(r.specificKw, 3)}</td>
                    <td className="px-3 py-2">{fmt(r.annualKwh, 0, "kWh")}</td>
                    <td className="px-3 py-2">{r.annualSavingCost !== null ? `₹ ${Math.round(r.annualSavingCost).toLocaleString("en-IN")}` : fmt(r.annualSavingKwh, 0, "kWh")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
