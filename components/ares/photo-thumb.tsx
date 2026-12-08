"use client";
// Shows any photo value: one taken here, one already shared, or a teammate's (fetched once from
// ARES Console, then kept on the device). Tap to see it full size.
import { useEffect, useState } from "react";
import { ImageOff } from "lucide-react";
import { photoUrl } from "@/lib/ares/photos";
import { useAuthStore } from "@/lib/auth-store";

export function PhotoThumb({ value, alt, className = "h-14 w-20" }: { value: string | null | undefined; alt: string; className?: string }) {
  const token = useAuthStore((s) => s.consoleToken);
  const [src, setSrc] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let live = true;
    photoUrl(value, token).then((u) => { if (live) setSrc(u); });
    return () => { live = false; };
  }, [value, token]);
  if (!value) return null;
  if (!src) return <span className={`grid place-items-center rounded-lg bg-[#0b4a22]/[0.05] text-neutral-500 ${className}`} title="Photo not on this device yet"><ImageOff className="size-4" /></span>;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`overflow-hidden rounded-lg bg-[#0b4a22]/[0.05] ${className}`}>
        <img src={src} alt={alt} className="h-full w-full object-cover" />
      </button>
      {open && (
        <button type="button" onClick={() => setOpen(false)} className="fixed inset-0 z-[130] grid place-items-center bg-[#0b4a22]/80 p-4" aria-label="Close photo">
          <img src={src} alt={alt} className="max-h-full max-w-full rounded-xl" />
        </button>
      )}
    </>
  );
}
