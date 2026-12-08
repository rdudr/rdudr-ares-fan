"use client";
// The company's logo (given when the audit was started in ARES Console), beside the company wherever
// the app lists or shows it. Fetched once per sitting; a building icon when there is none or the
// phone is offline.
import { useEffect, useState } from "react";
import { Building2 } from "lucide-react";
import { useAuthStore } from "@/lib/auth-store";
import { fetchPhoto } from "@/lib/ares/photos";

const cache = new Map<string, Promise<string | null>>();

export function CompanyLogo({ fileId, size = 40, className = "" }: { fileId?: string | null; size?: number; className?: string }) {
  const token = useAuthStore((s) => s.consoleToken);
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    if (!fileId || !token) { setSrc(null); return; }
    if (!cache.has(fileId)) cache.set(fileId, fetchPhoto(`ares-photo:${fileId}`, token));
    cache.get(fileId)!.then((u) => { if (alive) setSrc(u); if (!u) cache.delete(fileId); });
    return () => { alive = false; };
  }, [fileId, token]);
  const box = { width: size, height: size };
  return src ? (
    <img src={src} alt="" style={box} className={`shrink-0 rounded-xl bg-white object-contain ring-1 ring-black/[0.08] ${className}`} />
  ) : (
    <span style={box} className={`grid shrink-0 place-items-center rounded-xl bg-[#0b4a22]/[0.04] text-neutral-500 ${className}`}>
      <Building2 style={{ width: size * 0.5, height: size * 0.5 }} />
    </span>
  );
}
