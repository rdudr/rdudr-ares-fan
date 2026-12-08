"use client";
// Fans: the list, and the test sheet for one fan or blower in the order it is done on site
// (fan → duct → traverse → pressures and power → energy audit), with the results live beside it.
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Camera, Copy, Fan, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAppStore, blankFan, type FanEntry, type VelocityMode, type DuctShape } from "@/lib/store";
import { useAuthStore } from "@/lib/auth-store";
import { calcFan, densityAt, FAN_TYPES } from "@/lib/fan-calc";
import { captureCompressedPhoto } from "@/lib/photo-capture";
import { storePhoto } from "@/lib/ares/photos";
import { PhotoThumb } from "@/components/ares/photo-thumb";
import { Section, Grid, NumField, TextField, SelectField, Segmented, fmt } from "@/components/fan/fields";
import { ResultsPanel, VerdictPill } from "@/components/fan/results-panel";

type K = keyof FanEntry;

export default function FansPage() {
  const list = useAppStore((s) => s.fans);
  const add = useAppStore((s) => s.addFan);
  const update = useAppStore((s) => s.updateFan);
  const remove = useAppStore((s) => s.deleteFan);
  const userId = useAuthStore((s) => s.userId) ?? "local";
  const displayName = useAuthStore((s) => s.displayName);
  const [draft, setDraft] = useState<FanEntry | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  const startNew = () => { setEditingId(null); setDraft(blankFan(userId, displayName)); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const startEdit = (d: FanEntry) => { setEditingId(d.id); setDraft({ ...d, readings: d.readings ?? [] }); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const duplicate = (d: FanEntry) => {
    add({ ...d, id: crypto.randomUUID(), tag: `${d.tag} (copy)`, blowerPhoto: null, nameplatePhoto: null, thermalPhoto: null, createdAt: new Date().toISOString(), createdById: userId, recordedBy: displayName ?? d.recordedBy });
    toast.success(`Copied ${d.tag}`);
  };

  const save = () => {
    if (!draft) return;
    if (!draft.tag.trim()) return void toast.error("Give the fan a tag or name (e.g. Boiler ID fan).");
    const clash = list.find((d) => d.id !== editingId && d.tag.trim().toLowerCase() === draft.tag.trim().toLowerCase());
    if (clash && !window.confirm(`A fan tagged "${clash.tag}" already exists. Save another with the same tag?`)) return;
    if (editingId) { update(editingId, draft); toast.success(`${draft.tag} updated`); }
    else { add(draft); toast.success(`${draft.tag} added`); }
    setDraft(null); setEditingId(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.03em]">Fans and blowers</h1>
          <p className="text-sm text-neutral-600">Flow from a duct traverse, pressure rise, air power and fan efficiency against the typical range for the fan type.</p>
        </div>
        {!draft && <Button onClick={startNew} className="gap-2"><Plus /> Add fan</Button>}
      </div>

      {draft && <Editor draft={draft} setDraft={setDraft} editing={!!editingId} onSave={save} onCancel={() => { setDraft(null); setEditingId(null); }} />}

      {!draft && (list.length === 0 ? (
        <div className="rounded-[20px] border border-dashed border-black/15 bg-white p-8 text-center">
          <Fan className="mx-auto size-8 text-neutral-400" />
          <p className="mt-2 font-semibold">No fans yet</p>
          <p className="text-sm text-neutral-600">Add the first one, then enter the duct size, the traverse readings, the pressures and the input power.</p>
        </div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {list.map((d) => <FanCard key={d.id} d={d} onEdit={() => startEdit(d)} onCopy={() => duplicate(d)}
            onDelete={() => { if (window.confirm(`Delete ${d.tag}? Teammates will see it removed too.`)) { remove(d.id); toast.success(`${d.tag} deleted`); } }} />)}
        </div>
      ))}
    </div>
  );
}

function FanCard({ d, onEdit, onCopy, onDelete }: { d: FanEntry; onEdit: () => void; onCopy: () => void; onDelete: () => void }) {
  const r = useMemo(() => calcFan(d), [d]);
  return (
    <article className="rounded-[20px] border border-black/[0.08] bg-white p-4">
      <div className="flex items-start gap-3">
        {d.blowerPhoto || d.nameplatePhoto ? <PhotoThumb value={d.blowerPhoto || d.nameplatePhoto} alt={d.tag} className="h-14 w-14" /> : (
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-[#0f2a1a] text-white"><Fan className="size-6" /></span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-semibold">{d.tag}</p>
          <p className="text-[13px] text-neutral-600">{FAN_TYPES[d.fanType]?.label ?? d.fanType}{d.service ? ` · ${d.service}` : ""}</p>
          <div className="mt-1"><VerdictPill r={r} /></div>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-[#0b4a22]/[0.04] p-2"><p className="text-[11px] text-neutral-600">Efficiency</p><p className="font-semibold tabular-nums">{fmt(r.fanEff, 1, "%")}</p></div>
        <div className="rounded-xl bg-[#0b4a22]/[0.04] p-2"><p className="text-[11px] text-neutral-600">Flow</p><p className="font-semibold tabular-nums">{fmt(r.qM3h, 0, "m³/h")}</p></div>
        <div className="rounded-xl bg-[#0b4a22]/[0.04] p-2"><p className="text-[11px] text-neutral-600">Pressure rise</p><p className="font-semibold tabular-nums">{fmt(r.dpMmwc, 0, "mmWC")}</p></div>
      </div>
      {!r.ok && r.missing.length > 0 && <p className="mt-2 text-xs text-amber-800">Incomplete: {r.missing.join(", ")}.</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={onEdit}><Pencil /> Open</Button>
        <Button size="sm" variant="secondary" onClick={onCopy}><Copy /> Copy</Button>
        <Button size="sm" variant="ghost" onClick={onDelete} className="text-red-700"><Trash2 /> Delete</Button>
      </div>
      <p className="mt-2 text-[11px] text-neutral-500">Recorded by {d.recordedBy || "—"}</p>
    </article>
  );
}

function PhotoSlot({ label, value, onChange }: { label: string; value?: string | null; onChange: (v: string | null) => void }) {
  const [busy, setBusy] = useState(false);
  const take = async () => {
    setBusy(true);
    try { onChange(await storePhoto(await captureCompressedPhoto())); }
    catch (e) { if ((e as Error)?.message) toast.error((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-[#0b4a22]/[0.04] p-3">
      {value ? <PhotoThumb value={value} alt={label} className="h-14 w-20" /> : <span className="grid h-14 w-20 place-items-center rounded-lg bg-white text-neutral-400"><Camera className="size-5" /></span>}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{label}</p>
        <div className="mt-1 flex gap-2">
          <Button type="button" size="sm" variant="secondary" onClick={take} disabled={busy}>{value ? "Retake" : "Take / choose"}</Button>
          {value && <Button type="button" size="sm" variant="ghost" onClick={() => onChange(null)}>Remove</Button>}
        </div>
      </div>
    </div>
  );
}

const TYPE_OPTIONS = Object.entries(FAN_TYPES).map(([k, t]) => ({ value: k, label: `${t.group}: ${t.label} (${t.min}–${t.max} %)` }));
const COUPLINGS = ["Direct", "Belt", "Coupling"].map((v) => ({ value: v, label: v }));

function Editor({ draft, setDraft, editing, onSave, onCancel }: {
  draft: FanEntry; setDraft: (d: FanEntry) => void; editing: boolean; onSave: () => void; onCancel: () => void;
}) {
  const set = <F extends K>(k: F) => (v: FanEntry[F]) => setDraft({ ...draft, [k]: v });
  const num = (k: K, label: string, unit?: string, hint?: string, placeholder?: string) => (
    <NumField id={k} label={label} unit={unit} hint={hint} placeholder={placeholder} value={draft[k] as number | null | undefined} onChange={(v) => setDraft({ ...draft, [k]: v })} />
  );
  const r = useMemo(() => calcFan(draft), [draft]);
  const readings = draft.readings ?? [];
  const pitot = draft.velocityMode === "mmwc";
  const setReading = (i: number, v: number | null) => setDraft({ ...draft, readings: readings.map((x, j) => (j === i ? v ?? 0 : x)) });
  const rho = draft.airTemp != null ? densityAt(draft.airTemp, draft.baroMmHg ?? 760) : null;

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
      <div className="space-y-4">
        <Section step="1" title="Fan" hint="The tag is how the team and the report find this fan.">
          <Grid>
            <TextField id="tag" label="Tag / name *" value={draft.tag} onChange={set("tag")} placeholder="e.g. Boiler ID fan" />
            <TextField id="service" label="Serves" value={draft.service} onChange={set("service")} placeholder="e.g. Boiler, scrubber, stenter" />
            <TextField id="location" label="Location / section" value={draft.location} onChange={set("location")} />
            <TextField id="make" label="Make" value={draft.make} onChange={set("make")} />
            <TextField id="fanMaterial" label="Impeller material" value={draft.fanMaterial} onChange={set("fanMaterial")} placeholder="MS, SS, FRP" />
            <TextField id="testDate" label="Test date / time" value={draft.testDate} onChange={set("testDate")} />
          </Grid>
          <SelectField id="fanType" label="Fan type (typical efficiency)" value={draft.fanType} options={TYPE_OPTIONS} onChange={set("fanType")} />
          <Grid cols={4}>
            <SelectField id="coupling" label="Drive" value={draft.coupling || "Direct"} options={COUPLINGS} onChange={(v) => setDraft({ ...draft, coupling: v, driveEffPct: v === "Belt" ? (draft.driveEffPct && draft.driveEffPct !== 100 ? draft.driveEffPct : 95) : 100 })} />
            <TextField id="drive" label="Starter" value={draft.drive} onChange={set("drive")} placeholder="DOL, star-delta, VFD" />
            {num("ratedFlowCmh", "Rated flow", "m³/h")}
            {num("ratedHeadMmwc", "Rated pressure", "mmWC")}
            {num("ratedSpeedRpm", "Rated speed", "rpm")}
            {num("motorKw", "Motor rating", "kW")}
          </Grid>
          <div className="grid gap-2 sm:grid-cols-3">
            <PhotoSlot label="Fan photo" value={draft.blowerPhoto} onChange={set("blowerPhoto")} />
            <PhotoSlot label="Name-plate" value={draft.nameplatePhoto} onChange={set("nameplatePhoto")} />
            <PhotoSlot label="Thermal image" value={draft.thermalPhoto} onChange={set("thermalPhoto")} />
          </div>
        </Section>

        <Section step="2" title="Duct at the measuring point" hint="A straight run, away from bends and dampers. For a round duct, measure the outside periphery with a tape.">
          <Segmented<DuctShape> label="Duct" value={draft.ductShape} options={[{ value: "round", label: "Round" }, { value: "rect", label: "Rectangular" }]} onChange={set("ductShape")} />
          {draft.ductShape === "round" ? (
            <Grid cols={4}>
              {num("peripheryMm", "Periphery (outside)", "mm")}
              {num("thicknessMm", "Wall / insulation thickness", "mm")}
              {num("diameterMm", "Or inside diameter", "mm", "Used when no periphery is given")}
            </Grid>
          ) : (
            <Grid cols={4}>
              {num("widthMm", "Inside width", "mm")}
              {num("heightMm", "Inside height", "mm")}
            </Grid>
          )}
          <Grid cols={4}>
            {num("airTemp", "Air / gas temperature *", "°C")}
            {num("baroMmHg", "Barometric pressure", "mmHg", "760 at sea level")}
            {num("densityKgM3", "Density (override)", "kg/m³", rho !== null ? `Worked out: ${rho.toFixed(3)}` : undefined)}
          </Grid>
          {r.areaM2 !== null && <p className="text-xs text-neutral-600">Duct area {fmt(r.areaM2, 4)} m²{r.ductIdMm !== null ? ` (inside diameter ${fmt(r.ductIdMm, 0)} mm)` : ""}.</p>}
        </Section>

        <Section step="3" title="Traverse" hint="Readings across the duct at equal-area points (BEE: a full traverse). Pitot tube: velocity pressure in mmWC; anemometer: velocity in m/s.">
          <div className="flex flex-wrap items-end gap-4">
            <Segmented<VelocityMode> label="Readings are" value={draft.velocityMode} options={[{ value: "mmwc", label: "Pitot, mmWC" }, { value: "ms", label: "Velocity, m/s" }]} onChange={set("velocityMode")} />
            {pitot && <div className="w-48">{num("pitotCoeff", "Pitot coefficient Cp", "", "1 standard, ~0.85 S-type")}</div>}
          </div>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
            {readings.map((v, i) => (
              <div key={i} className="flex items-end gap-1">
                <NumField id={`rd${i}`} label={`Point ${i + 1}`} unit={pitot ? "mmWC" : "m/s"} value={v} onChange={(x) => setReading(i, x)} />
                <Button type="button" variant="ghost" size="icon" aria-label={`Remove point ${i + 1}`} onClick={() => setDraft({ ...draft, readings: readings.filter((_, j) => j !== i) })}><X /></Button>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="secondary" onClick={() => setDraft({ ...draft, readings: [...readings, 0] })}><Plus /> Add point</Button>
            {readings.length === 0 && <Button type="button" size="sm" variant="ghost" onClick={() => setDraft({ ...draft, readings: Array(12).fill(0) })}>Add 12 points</Button>}
          </div>
          {r.velocity !== null && <p className="text-xs text-neutral-600">Average velocity {fmt(r.velocity, 2)} m/s over {r.velocities.length} points · flow {fmt(r.qM3h, 0)} m³/h.</p>}
        </Section>

        <Section step="4" title="Pressures and power" hint="Static pressures with a U-tube or digital manometer on both sides of the fan; input power with a power analyser on the motor.">
          <Grid cols={4}>
            {num("pSuction", "Suction static pressure", "mmWC", "Negative under suction")}
            {num("pDischarge", "Discharge static pressure", "mmWC")}
            {num("inputKw", "Input power *", "kW")}
            {num("motorEffPct", "Motor efficiency *", "%")}
            {num("driveEffPct", "Drive (belt) efficiency", "%", "100 for direct drive")}
            {num("speedRpm", "Fan speed", "rpm")}
            {num("frequencyHz", "Frequency", "Hz")}
            {num("damperPct", "Damper / vane open", "%")}
          </Grid>
        </Section>

        <Section step="5" title="Energy audit" hint="For the yearly energy, its cost and the saving.">
          <Grid cols={4}>
            {num("hoursPerYear", "Running hours a year", "h")}
            {num("tariff", "Electricity tariff", "₹/kWh")}
            {num("targetEffPct", "Efficiency to aim for", "%", r.bench ? `Default: ${r.bench.min} % (bottom of the typical range)` : undefined)}
          </Grid>
        </Section>

        <Section title="Observations">
          <Grid cols={2}><TextField id="thermalImageNo" label="Thermal image no." value={draft.thermalImageNo} onChange={set("thermalImageNo")} placeholder="IR_0123" /></Grid>
          <textarea className="min-h-[90px] w-full rounded-xl border border-black/15 bg-white px-3.5 py-2.5 text-[15px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f2a1a]/20"
            value={draft.observation ?? ""} onChange={(e) => setDraft({ ...draft, observation: e.target.value })}
            placeholder="Damper position, belt condition, leaks in the ducting, vibration, impeller deposits …" />
        </Section>

        <div className="sticky bottom-3 z-10 flex gap-2 rounded-full bg-white/90 p-2 shadow-lg backdrop-blur">
          <Button onClick={onSave} size="lg" className="flex-1 gap-2"><Save /> {editing ? "Save changes" : "Save fan"}</Button>
          <Button onClick={onCancel} size="lg" variant="secondary">Cancel</Button>
        </div>
      </div>

      <aside className="xl:sticky xl:top-20 xl:max-h-[calc(100vh-6rem)] xl:overflow-y-auto">
        <ResultsPanel r={r} />
      </aside>
    </div>
  );
}
