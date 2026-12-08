"use client";
// Photos (name-plates, equipment, thermal images) shared with the team through ARES Console's file
// store. The record keeps only a reference, "ares-photo:<file id>"; the picture travels on its own,
// in resumable pieces, checked with SHA-256 on arrival (ARES Console docs/SYNC_API.md §3).
//
//   On this device a photo is either a JPEG data URL inside the app's own data (small apps), or
//   "dev-photo:<id>" from storePhoto(): the picture kept once in device storage (apps with many photos).
//   photoRef() queues it the first time it is seen and returns its reference once uploaded.
//   photoUrl() / <PhotoThumb> show any of them, a teammate's "ares-photo:<id>" included (fetched once,
//   then kept on the device).
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { get as idbGet, set as idbSet, del as idbDel, keys as idbKeys } from "idb-keyval";
import { APP } from "@/lib/ares/app";
import { CONSOLE_URL, consoleCall, ConsoleError } from "@/lib/ares/console";

export const PHOTO_PREFIX = "ares-photo:";
export const DEVICE_PREFIX = "dev-photo:";
const CHUNK = 4 * 1024 * 1024;
const blobKey = (id: string) => `${APP.storePrefix}-photo-${id}`;       // waiting to upload
const devKey = (id: string) => `${APP.storePrefix}-devphoto-${id}`;     // taken on this device
const cacheKey = (id: string) => `${APP.storePrefix}-cachephoto-${id}`; // a teammate's, fetched

// Apps with their own photo store (e.g. A-CMP's "acmp-photo:<id>") register it: those pictures are
// uploaded straight from that store, with no second copy on the device.
const localStores: { prefix: string; load: (ref: string) => Promise<Blob | null> }[] = [];
export function registerLocalPhotos(prefix: string, load: (ref: string) => Promise<Blob | null>) {
  if (!localStores.some((x) => x.prefix === prefix)) localStores.push({ prefix, load });
}
const localStore = (v: string) => localStores.find((x) => v.startsWith(x.prefix));

/** Keep a picture on this device; returns the value to save in the record ("dev-photo:<id>"). */
export async function storePhoto(dataUrl: string): Promise<string> {
  const id = crypto.randomUUID();
  await idbSet(devKey(id), dataUrl);
  return DEVICE_PREFIX + id;
}

/** A cheap fingerprint of a data URL, so the same picture is never uploaded twice. */
export function fingerprint(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 7) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return `${s.length.toString(36)}-${(h >>> 0).toString(36)}`;
}

type Ref = { fp: string; fileId: string; state: "pending" | "uploaded" | "failed"; error?: string; auditId: string };
type Meta = { auditId: string; recordId: string; field: string; tag?: string; kind: "photo" | "thermal"; caption: string };

type PhotoState = {
  refs: Record<string, Ref>;        // "<record id>:<field>" -> the uploaded (or queued) file
  known: Record<string, string>;    // file id -> fingerprint of the local copy (photos fetched from the team)
  uploading: boolean;
};

export const usePhotos = create<PhotoState>()(
  persist((): PhotoState => ({ refs: {}, known: {}, uploading: false }), {
    name: `${APP.storePrefix}-photos`,
    storage: createJSONStorage(() => localStorage),
    partialize: ({ uploading, ...rest }) => rest,
  }),
);

/**
 * The value a record carries for this photo: "ares-photo:<id>" once uploaded, undefined while it
 * waits (the record is sent again with the reference when the upload is done).
 */
export function photoRef(dataUrl: string | null | undefined, meta: Meta): string | undefined {
  if (!dataUrl) return undefined;
  if (dataUrl.startsWith(PHOTO_PREFIX)) return dataUrl;
  const device = dataUrl.startsWith(DEVICE_PREFIX) || !!localStore(dataUrl);
  if (!device && !dataUrl.startsWith("data:image/")) return undefined;
  const key = `${meta.recordId}:${meta.field}`;
  const fp = device ? dataUrl : fingerprint(dataUrl);
  const { refs, known } = usePhotos.getState();
  // A teammate's photo fetched to this device: it is already on the Console.
  const fetched = Object.entries(known).find(([, k]) => k === fp);
  if (fetched) return PHOTO_PREFIX + fetched[0];
  const r = refs[key];
  if (r && r.fp === fp && r.auditId === meta.auditId) return r.state === "uploaded" ? PHOTO_PREFIX + r.fileId : undefined;
  // New or replaced picture: queue it.
  const fileId = crypto.randomUUID();
  const queued = !device ? { dataUrl } : dataUrl.startsWith(DEVICE_PREFIX) ? { devId: dataUrl.slice(DEVICE_PREFIX.length) } : { localRef: dataUrl };
  idbSet(blobKey(fileId), { ...queued, ...meta }).catch(() => {});
  usePhotos.setState({ refs: { ...refs, [key]: { fp, fileId, state: "pending", auditId: meta.auditId } } });
  return undefined;
}

export const pendingPhotoCount = () => Object.values(usePhotos.getState().refs).filter((r) => r.state !== "uploaded").length;

function dataUrlBytes(dataUrl: string): { bytes: Uint8Array; mime: string } {
  const [head, b64] = dataUrl.split(",", 2);
  const mime = head.slice(5, head.indexOf(";"));
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { bytes, mime };
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Send every queued photo. Returns how many reached the Console. Safe to call often. */
export async function uploadPending(token: string | null): Promise<number> {
  if (!token || usePhotos.getState().uploading) return 0;
  usePhotos.setState({ uploading: true });
  let done = 0;
  try {
    for (const [key, r] of Object.entries(usePhotos.getState().refs)) {
      if (r.state === "uploaded") continue;
      const queued = await idbGet<{ dataUrl?: string; devId?: string; localRef?: string } & Meta>(blobKey(r.fileId)).catch(() => undefined);
      const fromStore = queued?.localRef ? await localStore(queued.localRef)?.load(queued.localRef).catch(() => null) : null;
      const picture = queued?.dataUrl ?? (queued?.devId ? await idbGet<string>(devKey(queued.devId)).catch(() => undefined) : undefined)
        ?? (fromStore ? await blobToDataUrl(fromStore) : undefined);
      const item = queued && picture ? { ...queued, dataUrl: picture } : undefined;
      if (!item) { setRef(key, { ...r, state: "failed", error: "The photo is no longer on this device." }); continue; }
      try {
        const { bytes, mime } = dataUrlBytes(item.dataUrl);
        const sha256 = await sha256Hex(bytes);
        // Announcing again (same id) tells how many bytes the Console already has: uploads resume.
        const announce = () => consoleCall<{ file: { received: number; status: string } }>("POST", "/api/files", {
          id: r.fileId, audit_id: item.auditId, kind: item.kind, equipment_tag: item.tag || undefined,
          caption: item.caption, taken_at: Date.now(), mime, size: bytes.length, sha256,
          name: `${(item.tag || item.field).replace(/[^\w.-]+/g, "_")}-${item.field}.jpg`,
        });
        let file = (await announce()).file;
        for (let tries = 0; file.status !== "ready" && tries < 50; tries++) {
          const res = await fetch(`${CONSOLE_URL}/api/files/${r.fileId}/content?offset=${file.received}`, {
            method: "PUT",
            headers: { "Content-Type": "application/octet-stream", Authorization: `Bearer ${token}` },
            body: bytes.slice(file.received, file.received + CHUNK) as BodyInit,
            signal: AbortSignal.timeout(120000),
          }).catch(() => { throw new ConsoleError("ARES Console is not reachable.", 0); });
          const data = (await res.json().catch(() => ({}))) as { file?: { received: number; status: string }; error?: string };
          if (res.status === 409) { file = (await announce()).file; continue; }
          if (!res.ok || !data.file) throw new ConsoleError(data.error || `Upload answered ${res.status}.`, res.status);
          file = data.file;
        }
        if (file.status !== "ready") throw new ConsoleError("The photo upload did not finish.", 500);
        setRef(key, { ...r, state: "uploaded", error: undefined });
        // Keep it: the same picture may be needed for the PDF; remove the queued copy only.
        idbDel(blobKey(r.fileId)).catch(() => {});
        done++;
      } catch (e) {
        if (e instanceof ConsoleError && e.offline) break; // try again when back online
        setRef(key, { ...r, state: "failed", error: (e as Error).message });
      }
    }
  } finally {
    usePhotos.setState({ uploading: false });
  }
  return done;
}

function setRef(key: string, r: Ref) {
  usePhotos.setState((s) => ({ refs: { ...s.refs, [key]: r } }));
}

/** Failed uploads are tried again on the next sync. */
export function retryFailedPhotos() {
  usePhotos.setState((s) => ({
    refs: Object.fromEntries(Object.entries(s.refs).map(([k, r]) => [k, r.state === "failed" ? { ...r, state: "pending" as const } : r])),
  }));
}

/** A teammate's photo as a data URL (null when it cannot be fetched now). */
export async function fetchPhoto(ref: string, token: string | null): Promise<string | null> {
  if (!token || !ref.startsWith(PHOTO_PREFIX)) return null;
  const id = ref.slice(PHOTO_PREFIX.length);
  try {
    const res = await fetch(`${CONSOLE_URL}/api/files/${id}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(60000) });
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result));
      fr.onerror = () => reject(fr.error);
      fr.readAsDataURL(blob);
    });
    usePhotos.setState((s) => ({ known: { ...s.known, [id]: fingerprint(dataUrl) } }));
    return dataUrl;
  } catch {
    return null;
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(blob);
  });
}

/** Any photo value as a file (for PDFs); null when it is not on this device and cannot be fetched. */
export async function photoBlob(value: string | null | undefined, token: string | null): Promise<Blob | null> {
  if (!value) return null;
  const store = localStore(value);
  if (store) return store.load(value).catch(() => null);
  const url = await photoUrl(value, token);
  return url ? (await fetch(url)).blob() : null;
}

/** Any photo value as something an <img> can show (null when not on this device and offline). */
export async function photoUrl(value: string | null | undefined, token: string | null): Promise<string | null> {
  if (!value) return null;
  if (value.startsWith("data:image/")) return value;
  const store = localStore(value);
  if (store) { const b = await store.load(value).catch(() => null); return b ? blobToDataUrl(b) : null; }
  if (value.startsWith(DEVICE_PREFIX)) return (await idbGet<string>(devKey(value.slice(DEVICE_PREFIX.length))).catch(() => undefined)) ?? null;
  if (value.startsWith(PHOTO_PREFIX)) {
    const id = value.slice(PHOTO_PREFIX.length);
    const cached = await idbGet<string>(cacheKey(id)).catch(() => undefined);
    if (cached) return cached;
    const fetched = await fetchPhoto(value, token);
    if (fetched) await idbSet(cacheKey(id), fetched).catch(() => {});
    return fetched;
  }
  return null;
}

/** Forget this device's photos (sign out and clear this device). */
export async function clearPhotoQueue() {
  const prefix = `${APP.storePrefix}-`;
  for (const k of await idbKeys().catch(() => [])) {
    const key = String(k);
    if (key.startsWith(`${prefix}photo-`) || key.startsWith(`${prefix}devphoto-`) || key.startsWith(`${prefix}cachephoto-`)) await idbDel(k).catch(() => {});
  }
  usePhotos.setState({ refs: {}, known: {} });
}
