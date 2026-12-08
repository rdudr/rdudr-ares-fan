"use client";
// How Fan Flow works it out: the BEE fan test, step by step, with the typical efficiencies.
import { Section } from "@/components/fan/fields";
import { FAN_TYPES } from "@/lib/fan-calc";

const F = ({ children }: { children: React.ReactNode }) => (
  <code className="block overflow-x-auto whitespace-pre rounded-xl bg-[#0b4a22]/[0.04] px-3 py-2 font-mono text-[13px] text-black">{children}</code>
);
const P = ({ children }: { children: React.ReactNode }) => <p className="text-sm leading-relaxed text-neutral-700">{children}</p>;
const th = "px-2 py-1.5 text-left font-medium text-neutral-600";
const td = "px-2 py-1.5 tabular-nums";

export default function FormulasPage() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-[-0.03em]">Formulas</h1>
        <p className="text-sm text-neutral-600">
          The fan performance test of the BEE guide book &quot;Energy Efficiency in Electrical Utilities&quot;, chapter 5 (Fans and Blowers):
          flow from a duct traverse, static pressure rise, air power and fan efficiency.
        </p>
      </div>

      <Section step="1" title="Duct area">
        <F>{"Round:        D_inside = periphery / π − 2 × wall thickness        A = π D² / 4\nRectangular:  A = width × height"}</F>
      </Section>

      <Section step="2" title="Gas density">
        <F>{"γ = 1.293 × 273 / (273 + t) × Pb / 760        kg/m³     t = gas temperature °C, Pb = barometric pressure mmHg"}</F>
      </Section>

      <Section step="3" title="Velocity and flow">
        <F>{"Pitot tube:   v = Cp × √(2 × 9.81 × Δp / γ)     Δp = velocity pressure, mmWC (kg/m²)\nAnemometer:   v as read\nv_avg = average of the traverse points        Q = v_avg × A   (m³/s)"}</F>
        <P>Take the traverse at equal-area points across a straight run of duct (BEE: away from bends, dampers and the fan itself). Cp is 1 for a standard (L-type) pitot tube and about 0.85 for an S-type.</P>
      </Section>

      <Section step="4" title="Pressure rise, air power and efficiency">
        <F>{"Δp_static = discharge static pressure − suction static pressure      mmWC\nAir power   = Q × Δp_static / 102                                         kW\nShaft power = input kW × motor efficiency × drive efficiency\nFan efficiency    = air power / shaft power × 100\nSystem efficiency = air power / input kW × 100\nSpecific power    = input kW per 1000 m³/h"}</F>
        <table className="w-full text-sm">
          <thead><tr><th className={th}>Fan type</th><th className={th}>Typical peak efficiency</th></tr></thead>
          <tbody>{Object.values(FAN_TYPES).map((t) => <tr key={t.label} className="border-t border-black/[0.06]"><td className={td}>{t.group}: {t.label}</td><td className={td}>{t.min}–{t.max} %</td></tr>)}</tbody>
        </table>
      </Section>

      <Section step="5" title="Energy audit">
        <F>{"Energy a year  = input kW × running hours\nSaving a year  = energy × (1 − fan efficiency / target efficiency)     (when below the target)\nTarget         = typed in, or the bottom of the typical range for the type"}</F>
        <P>A damper less than 80 % open is flagged: controlling the flow by speed (VFD) instead of throttling saves power, since fan power falls with the cube of the speed.</P>
      </Section>
    </div>
  );
}
