"use client";
// Form pieces for the fan sheet: a section card, number / text / choice fields. A number
// field keeps what is being typed ("1." or "0.00") and hands the parent a number (or null).
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export function Section({ step, title, hint, children, className }: { step?: string; title: string; hint?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("space-y-4 rounded-[20px] border border-black/[0.08] bg-white p-5", className)}>
      <header className="flex items-start gap-3">
        {step && <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#0f2a1a] text-xs font-semibold text-white">{step}</span>}
        <div>
          <h2 className="text-base font-semibold tracking-tight">{title}</h2>
          {hint && <p className="mt-0.5 text-[13px] text-neutral-600">{hint}</p>}
        </div>
      </header>
      {children}
    </section>
  );
}

export const Grid = ({ children, cols = 3 }: { children: React.ReactNode; cols?: 2 | 3 | 4 }) => (
  <div className={cn("grid gap-3", cols === 2 && "sm:grid-cols-2", cols === 3 && "sm:grid-cols-2 lg:grid-cols-3", cols === 4 && "grid-cols-2 lg:grid-cols-4")}>{children}</div>
);

const inputCls = "h-11 w-full rounded-xl border border-black/15 bg-white px-3.5 text-[15px] text-black placeholder:text-neutral-400 focus-visible:outline-none focus-visible:border-black/40 focus-visible:ring-2 focus-visible:ring-[#0f2a1a]/20";

function Wrap({ id, label, unit, hint, children }: { id: string; label: string; unit?: string; hint?: string; children: React.ReactNode }) {
  return (
    <label htmlFor={id} className="block space-y-1.5">
      <span className="flex items-baseline justify-between gap-2 text-[13px] font-medium text-neutral-700">
        <span>{label}</span>
        {unit && <span className="text-xs font-normal text-neutral-500">{unit}</span>}
      </span>
      {children}
      {hint && <span className="block text-xs text-neutral-500">{hint}</span>}
    </label>
  );
}

export function NumField({ id, label, unit, hint, value, onChange, placeholder, step = "any" }: {
  id: string; label: string; unit?: string; hint?: string; value: number | null | undefined; onChange: (v: number | null) => void; placeholder?: string; step?: string;
}) {
  const [text, setText] = useState(value === null || value === undefined ? "" : String(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(value === null || value === undefined ? "" : String(value));
  }, [value]);
  return (
    <Wrap id={id} label={label} unit={unit} hint={hint}>
      <input id={id} inputMode="decimal" type="text" className={cn(inputCls, "tabular-nums")} placeholder={placeholder} value={text} step={step}
        onFocus={() => { focused.current = true; }}
        onBlur={() => { focused.current = false; setText(value === null || value === undefined ? "" : String(value)); }}
        onChange={(e) => {
          const t = e.target.value.replace(",", ".");
          if (!/^-?\d*\.?\d*(e-?\d*)?$/i.test(t)) return; // numbers only
          setText(t);
          const v = t === "" || t === "-" || t === "." ? null : Number(t);
          onChange(v !== null && Number.isFinite(v) ? v : null);
        }} />
    </Wrap>
  );
}

export function TextField({ id, label, hint, value, onChange, placeholder }: { id: string; label: string; hint?: string; value: string | null | undefined; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <Wrap id={id} label={label} hint={hint}>
      <input id={id} type="text" className={inputCls} placeholder={placeholder} value={value ?? ""} onChange={(e) => onChange(e.target.value)} />
    </Wrap>
  );
}

export function SelectField<T extends string | number>({ id, label, hint, value, options, onChange }: {
  id: string; label: string; hint?: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void;
}) {
  return (
    <Wrap id={id} label={label} hint={hint}>
      <select id={id} className={cn(inputCls, "pr-8")} value={String(value)}
        onChange={(e) => { const o = options.find((x) => String(x.value) === e.target.value); if (o) onChange(o.value); }}>
        {options.map((o) => <option key={String(o.value)} value={String(o.value)}>{o.label}</option>)}
      </select>
    </Wrap>
  );
}

/** Two or three choices as pills (the selected one is black, as in the Console). */
export function Segmented<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="space-y-1.5">
      <span className="block text-[13px] font-medium text-neutral-700">{label}</span>
      <div className="inline-flex flex-wrap gap-1 rounded-full bg-[#0b4a22]/[0.05] p-1">
        {options.map((o) => (
          <button key={String(o.value)} type="button" onClick={() => onChange(o.value)} aria-pressed={o.value === value}
            className={cn("rounded-full px-4 py-1.5 text-sm font-semibold transition-colors", o.value === value ? "bg-[#0b4a22] text-white" : "text-neutral-700 hover:text-black")}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------- formatting ----------
export const fmt = (v: number | null | undefined, d = 1, unit = "") =>
  v === null || v === undefined || !Number.isFinite(v) ? "—" : `${v.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d })}${unit ? ` ${unit}` : ""}`;
export const fmtW = (v: number | null | undefined) =>
  v === null || v === undefined ? "—" : Math.abs(v) >= 10000 ? fmt(v / 1000, 2, "kW") : fmt(v, v >= 100 ? 0 : 1, "W");
