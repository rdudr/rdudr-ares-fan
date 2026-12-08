"use client";
// Saves a generated file: a browser download on the web, the Documents folder in the Android app
// (then optionally the phone's share sheet). Returns the saved name / URI, or null.
export async function saveFile(bytes: Uint8Array, filename: string, mime: string, share = false): Promise<string | null> {
  const { Capacitor } = await import("@capacitor/core");
  if (Capacitor.isNativePlatform()) {
    const { Filesystem, Directory } = await import("@capacitor/filesystem");
    let b64 = "";
    for (let i = 0; i < bytes.length; i += 0x8000) b64 += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    b64 = btoa(b64);
    for (const dir of [Directory.Documents, Directory.Cache]) {
      try {
        const r = await Filesystem.writeFile({ path: filename, data: b64, directory: dir, recursive: true });
        if (share) {
          const { Share } = await import("@capacitor/share");
          await Share.share({ title: filename, url: r.uri, dialogTitle: "Share report" }).catch(() => {});
        }
        return r.uri;
      } catch { /* try the next folder */ }
    }
    return null;
  }
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return filename;
}

export const fileStem = (company: string | null | undefined, what: string) =>
  `${(company || "Plant").replace(/[^\w-]+/g, "_").slice(0, 40)}_${what}_${new Date().toISOString().slice(0, 10)}`;
