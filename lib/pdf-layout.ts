// One picture-and-text layout for the AR field-app reports (the same file is copied into every app).
//
//  • photoPair()      the thermal image and its normal (reference) photo side by side under one
//                     caption, as in the compressor (A-CMP) report. When only one of the two is there,
//                     it is drawn alone, centred and a little larger: no empty frame, no gap.
//  • nameplateBlock() the equipment's details with its name-plate photo on the left and the details
//                     on the right; with no photo the details take the full width.
//  • keyFigures()     an autoTable hook that marks the figures a reader looks for first (load factor,
//                     efficiency, SEC, savings, payback, verdict): bold on a pale amber marker, which
//                     still reads when printed in black and white. Name-plate / design values are not
//                     marked, so only the measured result stands out.
//
// Only pictures that are really there are drawn: a photo deleted in the app is a null / missing
// reference, and the caller passes null for it.
import type { jsPDF } from "jspdf";
import autoTable, { type CellHookData, type UserOptions } from "jspdf-autotable";

type RGB = [number, number, number];
/** A picture ready for jsPDF: a data URL, with its pixel size when known. */
export type LayoutPhoto = { data: string; w?: number; h?: number } | string;

export const HL = {
  fill: [255, 241, 194] as RGB, // pale amber marker
  text: [15, 23, 42] as RGB,
  frame: [203, 213, 225] as RGB,
  frameFill: [248, 250, 252] as RGB,
  muted: [100, 116, 139] as RGB,
  ink: [15, 23, 42] as RGB,
};

/** The terms whose figures are marked. Kept short on purpose: a report with everything marked has nothing marked. */
export const KEY_TERMS =
  /(load factor|loading\s*%|% ?load(ing)?\b|efficien|\beff\b|\bSEC\b|specific (energy|power|fuel|steam)|kW\/CFM|kW\/TR|\bCOP\b|\bEER\b|saving|\bsaves?\b|payback|verdict)/i;
/** Labels that are design / name-plate values, inputs (motor efficiency) or deviations, never marked. */
const NOT_KEY = /^(rated|design|name-?plate|nominal|nema|iec|ie\d|standard|bee|target)\b|^motor eff|\bclass\b|\bdev\.|deviation|\(rated\)|\(design\)|name-?plate|formula|how /i;

const cellText = (c: { text?: string[]; raw?: unknown } | undefined): string =>
  c ? (Array.isArray(c.text) && c.text.length ? c.text.join(" ") : typeof c.raw === "string" ? c.raw : String((c.raw as { content?: unknown })?.content ?? "")) : "";

export const isKeyLabel = (label: string, extra?: RegExp) => {
  const s = label.replace(/\s+/g, " ").trim();
  if (!s || NOT_KEY.test(s)) return false;
  return KEY_TERMS.test(s) || (!!extra && extra.test(s));
};

const empty = (s: string) => !s.trim() || /^[-—–]+$/.test(s.trim()) || /^n\/?a$/i.test(s.trim());

/** Marks one cell as a key figure. */
export function markCell(d: CellHookData) {
  const st = d.cell.styles;
  // a cell already toned (a verdict in green / amber / red) keeps its own colours
  // and a figure already coloured (an efficiency band) keeps its colour on the marker
  const raw = d.cell.raw as { styles?: { fillColor?: unknown; textColor?: unknown } } | undefined;
  if (raw && typeof raw === "object" && raw.styles?.fillColor) { st.fontStyle = "bold"; return; }
  st.fillColor = HL.fill;
  if (!(raw && typeof raw === "object" && raw.styles?.textColor)) st.textColor = HL.text;
  st.fontStyle = "bold";
}

/**
 * autoTable didParseCell hook. A value is marked when
 *  - its column header is a key term (tables with a head row), or
 *  - the cell to its left is a key-term label (label / value tables), or
 *  - it is the value column of a two-column row whose first cell is a key-term label.
 * `extra` adds an app's own terms (for example /lux|LPD/ for lighting).
 */
export function keyFigures(extra?: RegExp) {
  return (d: CellHookData) => {
    if (d.section !== "body") return;
    const txt = cellText(d.cell as never);
    if (empty(txt)) return;
    const cols = d.table.columns;
    const idx = d.column.index;
    // header of this column
    const headRow = d.table.head?.[d.table.head.length - 1];
    if (headRow) {
      const hc = headRow.cells[idx as unknown as number] ?? (headRow.cells as unknown as Record<string, unknown>)[cols[idx]?.dataKey as string];
      const h = cellText(hc as never);
      if (h && idx > 0 && isKeyLabel(h, extra)) { markCell(d); return; }
    }
    const at = (k: number) => cellText((d.row.cells[k] ?? (d.row.cells as unknown as Record<string, unknown>)[cols[k]?.dataKey as string]) as never);
    if (!headRow) {
      // label | value | label | value ...: a value whose label (to its left) is a key term
      if (idx % 2 === 1 && isKeyLabel(at(idx - 1), extra)) markCell(d);
      return;
    }
    // a result table (Quantity | ... | Result): the last column of a row named by a key term
    if (idx === cols.length - 1 && idx > 0 && isKeyLabel(at(0), extra)) markCell(d);
  };
}

/** Wraps a table's options so key figures are marked, keeping the table's own didParseCell. */
export function withKeyFigures(opts: UserOptions, extra?: RegExp): UserOptions {
  const own = opts.didParseCell;
  const hook = keyFigures(extra);
  return { ...opts, didParseCell: (d) => { hook(d); own?.(d); } };
}

// ── pictures ────────────────────────────────────────────────────────────────

function props(doc: jsPDF, p: LayoutPhoto): { data: string; w: number; h: number; fmt: string } | null {
  const data = typeof p === "string" ? p : p?.data;
  if (!data || typeof data !== "string" || !data.startsWith("data:image")) return null;
  const fmt = /^data:image\/png/i.test(data) ? "PNG" : "JPEG";
  let w = typeof p === "string" ? 0 : p.w ?? 0;
  let h = typeof p === "string" ? 0 : p.h ?? 0;
  if (!w || !h) {
    try { const ip = doc.getImageProperties(data); w = ip.width; h = ip.height; } catch { return null; }
  }
  return w > 0 && h > 0 ? { data, w, h, fmt } : null;
}

/** True when the picture can really be drawn. */
export const drawable = (doc: jsPDF, p: LayoutPhoto | null | undefined): p is LayoutPhoto => !!p && !!props(doc, p);

/** One framed picture fitted in the box with its shape kept, its title in the frame's top line. */
export function photoFrame(doc: jsPDF, x: number, y: number, w: number, h: number, title: string, p: LayoutPhoto): boolean {
  const pp = props(doc, p);
  if (!pp) return false;
  doc.setDrawColor(...HL.frame);
  doc.setLineWidth(0.2);
  doc.setFillColor(...HL.frameFill);
  doc.rect(x, y, w, h, "FD");
  const titled = !!title;
  if (titled) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(...HL.muted);
    doc.text(doc.splitTextToSize(title, w - 4)[0] as string, x + 2, y + 4);
  }
  const top = y + (titled ? 6 : 2), avail = h - (titled ? 8 : 4), availW = w - 4;
  const k = Math.min(availW / pp.w, avail / pp.h);
  const iw = pp.w * k, ih = pp.h * k;
  try {
    doc.addImage(pp.data, pp.fmt, x + 2 + (availW - iw) / 2, top + (avail - ih) / 2, iw, ih, undefined, "FAST");
  } catch {
    return false;
  }
  return true;
}

export type PairOpts = {
  /** Left edge and width of the area the pair may use. */
  x: number;
  w: number;
  /** Height of the frames (default 62 mm, as in A-CMP). */
  h?: number;
  /** Line above the frames, e.g. "Motor terminal box · image no. 12". */
  caption?: string | null;
  /** Called with the height needed; returns the y to draw at (a new page when it does not fit). */
  ensureSpace: (y: number, needed: number) => number;
};

/**
 * The thermal image and its reference photo side by side under one caption. A missing one is left
 * out and the other is drawn alone, centred, at up to 1.4× the pair width (never a blank frame).
 * Returns the y below the block (unchanged when neither picture is there).
 */
export function photoPair(
  doc: jsPDF, y: number, o: PairOpts,
  left: { title: string; photo: LayoutPhoto | null | undefined },
  right: { title: string; photo: LayoutPhoto | null | undefined },
): number {
  const shown = [left, right].filter((p) => drawable(doc, p.photo));
  if (!shown.length) return y;
  const h = o.h ?? 62;
  y = o.ensureSpace(y, h + (o.caption ? 7 : 2));
  if (o.caption) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(...HL.ink);
    doc.text(doc.splitTextToSize(o.caption, o.w)[0] as string, o.x, y + 3.5);
    y += 5.5;
  }
  const gap = 4;
  const half = (o.w - gap) / 2;
  if (shown.length === 2) {
    photoFrame(doc, o.x, y, half, h, shown[0].title, shown[0].photo!);
    photoFrame(doc, o.x + half + gap, y, half, h, shown[1].title, shown[1].photo!);
  } else {
    // one picture: a frame shaped to the picture, centred, so there is no empty half
    const pp = props(doc, shown[0].photo!)!;
    const innerH = h - 8;
    const fw = Math.min(o.w, Math.max(half, (pp.w / pp.h) * innerH + 4));
    photoFrame(doc, o.x + (o.w - fw) / 2, y, fw, h, shown[0].title, shown[0].photo!);
  }
  return y + h + 4;
}

/** Pictures with their titles, two to a row (the last one centred when alone). Only real pictures. */
export function photoRows(doc: jsPDF, y: number, o: PairOpts, items: { title: string; photo: LayoutPhoto | null | undefined }[]): number {
  const list = items.filter((p) => drawable(doc, p.photo));
  for (let i = 0; i < list.length; i += 2) {
    y = photoPair(doc, y, { ...o, caption: i === 0 ? o.caption : null }, list[i], list[i + 1] ?? { title: "", photo: null });
  }
  return y;
}

export type NameplateOpts = {
  x: number;
  w: number;
  /** Width of the photo column (default 58 mm). */
  photoW?: number;
  /** Tallest the photo may be (default 78 mm). */
  maxH?: number;
  title?: string;
  ensureSpace: (y: number, needed: number) => number;
};

/**
 * Name-plate photo on the left, the details on the right. `details(left, width, y)` draws the
 * details in the given column (usually an autoTable with margin.left = left and tableWidth = width)
 * and returns the y below them. With no photo the details get the full width.
 * Returns the y below whichever is taller.
 */
export function nameplateBlock(
  doc: jsPDF, y: number, o: NameplateOpts, photo: LayoutPhoto | null | undefined,
  details: (left: number, width: number, y: number) => number,
): number {
  if (!drawable(doc, photo)) return details(o.x, o.w, y);
  const pp = props(doc, photo)!;
  const pw = o.photoW ?? 58;
  const fh = Math.min(o.maxH ?? 78, Math.max(36, ((pw - 4) * pp.h) / pp.w + 8));
  y = o.ensureSpace(y, Math.min(fh, 50) + 4);
  const startPage = doc.getNumberOfPages();
  const gap = 4;
  photoFrame(doc, o.x, y, pw, fh, o.title ?? "Name-plate", photo);
  const end = details(o.x + pw + gap, o.w - pw - gap, y);
  // the details ran onto a new page: the photo stays with their start
  if (doc.getNumberOfPages() !== startPage) return end;
  return Math.max(end, y + fh + 4);
}

/** A label / value table drawn in a column (used by nameplateBlock callers). */
export function kvColumn(
  doc: jsPDF, y: number, left: number, width: number, pairs: [string, string][],
  opts: { perRow?: 1 | 2; labelFill?: RGB; fontSize?: number; extra?: RegExp; marginTop?: number; marginBottom?: number; pageW?: number } = {},
): number {
  const perRow = opts.perRow ?? (width > 120 ? 2 : 1);
  const body: string[][] = [];
  for (let i = 0; i < pairs.length; i += perRow) {
    const row: string[] = [];
    for (let k = 0; k < perRow; k++) row.push(...(pairs[i + k] ?? ["", ""]));
    body.push(row);
  }
  const labW = perRow === 2 ? width * 0.22 : width * 0.42;
  const valW = perRow === 2 ? width * 0.28 : width * 0.58;
  const pageW = opts.pageW ?? doc.internal.pageSize.getWidth();
  const colStyles: Record<number, Record<string, unknown>> = {};
  for (let k = 0; k < perRow * 2; k++) {
    colStyles[k] = k % 2 === 0
      ? { cellWidth: labW, fontStyle: "bold", textColor: HL.muted, fillColor: opts.labelFill ?? [241, 245, 249] }
      : { cellWidth: valW };
  }
  autoTable(doc, withKeyFigures({
    startY: y,
    body,
    theme: "grid",
    margin: { left, right: pageW - left - width, top: opts.marginTop ?? 20, bottom: opts.marginBottom ?? 18 },
    tableWidth: width,
    styles: { font: "helvetica", fontSize: opts.fontSize ?? 8, cellPadding: 1.6, textColor: HL.ink, lineColor: HL.frame, lineWidth: 0.15, overflow: "linebreak", valign: "middle" },
    columnStyles: colStyles,
  }, opts.extra));
  return ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 4;
}

/**
 * Any photo value the apps keep ("dev-photo:<id>", "ares-photo:<id>", a data URL) as a JPEG for the
 * PDF, with its size. Goes through the kit's photoUrl() and an <img> rather than fetch(), because
 * the Console serves the apps with a CSP that blocks fetch("data:…"). null when the picture is not
 * on this device and cannot be fetched (or was deleted: an empty value).
 */
export async function loadPhoto(value: string | null | undefined, token: string | null, maxSide = 1400): Promise<{ data: string; w: number; h: number } | null> {
  if (!value) return null;
  try {
    let url: string | null = value.startsWith("data:image/") ? value : null;
    if (!url) {
      const { photoUrl } = await import("@/lib/ares/photos");
      url = await photoUrl(value, token);
    }
    if (!url) return null;
    if (typeof document === "undefined") return url.startsWith("data:image/") ? { data: url, w: 0, h: 0 } : null; // scripts: jsPDF reads the size
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url!; });
    const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff"; // transparent PNGs would turn black as JPEG
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    return { data: c.toDataURL("image/jpeg", 0.82), w: c.width, h: c.height };
  } catch {
    return null; // an unreadable picture is left out rather than stopping the report
  }
}
