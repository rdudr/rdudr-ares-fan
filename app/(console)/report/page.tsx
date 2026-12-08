"use client";
// Report: the PDF and the Excel workbook for this plant's fans, made on the device.
// Team data itself is shared automatically through ARES Console.
import { useState } from "react";
import { toast } from "sonner";
import { FileSpreadsheet, FileText, Loader2, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Section } from "@/components/fan/fields";
import { useAppStore } from "@/lib/store";
import { useAuthStore } from "@/lib/auth-store";
import { calcFan } from "@/lib/fan-calc";
import { saveFile, fileStem } from "@/lib/save-file";

export default function ReportPage() {
  const profile = useAppStore((s) => s.profile);
  const list = useAppStore((s) => s.fans);
  const displayName = useAuthStore((s) => s.displayName);
  const token = useAuthStore((s) => s.consoleToken);
  const [engineer, setEngineer] = useState(displayName || "");
  const [busy, setBusy] = useState<string | null>(null);
  const complete = list.filter((d) => calcFan(d).fanEff !== null).length;

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try { await fn(); } catch (e) { toast.error((e as Error).message || "Could not make the file."); } finally { setBusy(null); }
  };
  const pdf = (share: boolean) => run(share ? "pdfShare" : "pdf", async () => {
    const { buildPdf } = await import("@/lib/fan-pdf");
    const bytes = await buildPdf(profile, list, engineer || "Field engineer", token);
    const saved = await saveFile(bytes, `${fileStem(profile?.companyName, "Fans")}.pdf`, "application/pdf", share);
    if (saved) toast.success("PDF report saved"); else toast.error("Could not save the PDF.");
  });
  const xlsx = (share: boolean) => run(share ? "xlsxShare" : "xlsx", async () => {
    const { workbookBytes } = await import("@/lib/fan-excel");
    const saved = await saveFile(workbookBytes(profile, list, engineer || "Field engineer"), `${fileStem(profile?.companyName, "Fans")}.xlsx`,
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", share);
    if (saved) toast.success("Excel workbook saved"); else toast.error("Could not save the Excel file.");
  });
  const spin = (k: string) => (busy === k ? <Loader2 className="animate-spin" /> : null);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-[-0.03em]">Report</h1>
        <p className="text-sm text-neutral-600">
          {list.length} fan{list.length === 1 ? "" : "s"}, {complete} with the efficiency worked out. Your team&apos;s data is shared automatically through ARES Console.
        </p>
      </div>

      <Section title="Auditing engineer">
        <input className="h-11 w-full max-w-sm rounded-xl border border-black/15 bg-white px-3.5 text-[15px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f2a1a]/20"
          value={engineer} onChange={(e) => setEngineer(e.target.value)} placeholder="Your name" />
      </Section>

      <Section title="PDF report" hint="Summary of all fans, then for each: the fan, the duct and traverse, pressures and power, flow, air power and efficiency against the typical range, energy audit, photos and recommendations.">
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => pdf(false)} disabled={!list.length || !!busy}>{spin("pdf") ?? <FileText />} Download PDF</Button>
          <Button variant="secondary" onClick={() => pdf(true)} disabled={!list.length || !!busy}>{spin("pdfShare") ?? <Share2 />} Share PDF</Button>
        </div>
      </Section>

      <Section title="Excel workbook" hint="Every reading and every result, one row per fan, plus every traverse point: for the final report and your own records.">
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => xlsx(false)} disabled={!list.length || !!busy}>{spin("xlsx") ?? <FileSpreadsheet />} Download Excel</Button>
          <Button variant="secondary" onClick={() => xlsx(true)} disabled={!list.length || !!busy}>{spin("xlsxShare") ?? <Share2 />} Share Excel</Button>
        </div>
      </Section>
    </div>
  );
}
