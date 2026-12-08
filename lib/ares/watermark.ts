// AR kit: a hidden watermark in every PDF report the app makes. Master copy:
// ares-ops clients/ar-app-kit (from KISEM), copied unchanged to each app's lib/ares/watermark.ts.
//
// Nothing shows on the page. What a copy carries, so a leaked report leads back to who made it:
//   - on every page, invisible text (PDF text render mode 3: never drawn, but there when the text is
//     copied, searched or extracted): app, report, issued to name (login), date and time, a code;
//   - the document properties (author, subject, keywords, creator) and XMP metadata, with the same.
// The code is also sent to ARES Console (activity log: pdf.issued) when online, so it can be looked up.
// Use: call stampPdf(doc, "Motor load report") just before doc.output(...) or doc.save(...).
import type { jsPDF } from "jspdf";
import { useAuthStore } from "../auth-store";
import { APP } from "./app";
import { consoleCall } from "./console";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function newCode(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return "PDF-" + Array.from(bytes, b => ALPHABET[b % ALPHABET.length]).join("");
}
const ist = (t: number) => new Date(t + 5.5 * 3600e3).toISOString().replace("T", " ").slice(0, 16) + " IST";
const ascii = (s: string) => s.normalize("NFKD").replace(/[^\x20-\x7e]/g, "");

/** Marks the document; returns the code. Never throws: a report is always made, marked or not. */
export function stampPdf(doc: jsPDF, what = "Report"): string {
  const code = newCode();
  try {
    const { userId, displayName } = useAuthStore.getState();
    const login = userId || "not signed in";
    const name = displayName || login;
    const when = ist(Date.now());
    const line = ascii(`AR ${APP.name} ${what} | issued to ${name} (${login}) | ${when} | code ${code} | ` +
      `Copyright (c) ${new Date().getFullYear()} AR Enterprise (AR Energy Services). Confidential. Not to be copied or used to build another tool. ` +
      `Permission: energy_arenterprise@outlook.com. www.arenergyservices.in`);

    doc.setProperties({
      author: "AR Enterprise (AR Energy Services)",
      subject: ascii(`${APP.name} ${what}. Issued to ${name} (${login}) on ${when}. Code ${code}.`),
      keywords: ascii(`AR; confidential; ${code}; ${login}`),
      creator: ascii(`AR ${APP.name}`),
    });
    try {
      const xmp = ascii(`AR; issued to ${login}; ${when}; code ${code}; app ${APP.code}`).replace(/[<&>"]/g, "");
      (doc as unknown as { addMetadata?: (x: string, ns?: string) => void }).addMetadata?.(xmp, "https://api.arenergyservices.in/ns/1/");
    } catch { /* metadata is a bonus */ }

    // Invisible text on every page, then everything put back as it was.
    const page = doc.getCurrentPageInfo().pageNumber;
    const font = doc.getFont();
    const size = doc.getFontSize();
    doc.setFont("helvetica", "normal");
    doc.setFontSize(3);
    for (let p = 1; p <= doc.getNumberOfPages(); p++) {
      doc.setPage(p);
      const w = doc.internal.pageSize.getWidth(), h = doc.internal.pageSize.getHeight();
      const k = doc.internal.scaleFactor; // points per unit
      const lines = doc.splitTextToSize(line, w - 8 / k * 2.83);
      doc.text(lines, 4 / k * 2.83, h - (lines.length + 1) * (3 / k), { renderingMode: "invisible" });
    }
    doc.setPage(page);
    doc.setFont(font.fontName, font.fontStyle);
    doc.setFontSize(size);

    // Best effort: the Console's activity log keeps the code (offline: the file still names the person).
    consoleCall("POST", "/api/device/pdf-issued", { code, what: ascii(what).slice(0, 120), kind: "pdf" }, { timeoutMs: 10000 }).catch(() => {});
  } catch { /* never stop a report over its watermark */ }
  return code;
}
