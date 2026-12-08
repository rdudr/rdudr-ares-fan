"use client";
import { asset } from "@/lib/ares/base-path";
// The app frame, the same in every AR app and modelled on ARES Console: a light sidebar where the
// current page is a black pill, a frosted top bar with the page title, connection state and the
// person, and on phones a slide-in menu. The company bar sits under the top bar on every page.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Menu, X, type LucideIcon } from "lucide-react";
import { LogoutButton } from "@/components/auth/logout-button";
import { CompanyBar } from "@/components/ares/company-bar";
import { APP } from "@/lib/ares/app";
import { cn } from "@/lib/utils";

// match: other paths that belong to this item (e.g. a list page and its detail pages).
export type NavItem = { href: string; label: string; icon: LucideIcon; match?: string[] };
const isActive = (path: string, n: NavItem) => (n.match ?? [n.href]).some((p) => path === p || path.startsWith(`${p}/`));

function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);
  return online;
}

function Brand() {
  return (
    <Link href="/dashboard" className="flex items-center gap-2.5 px-2.5 pb-4 pt-1 text-black no-underline">
      <img src={asset("/logo.png")} alt="" className="h-8 w-8 rounded-[9px] bg-white object-contain" />
      <span className="leading-tight">
        <b className="block text-[17px] font-semibold tracking-[-0.03em]">{APP.name}</b>
        <small className="text-[11.5px] text-neutral-600">AR Energy Services</small>
      </span>
    </Link>
  );
}

function NavLinks({ nav, active, onPick }: { nav: NavItem[]; active: string; onPick?: () => void }) {
  return (
    <nav className="flex flex-col gap-0.5" aria-label="Sections">
      {nav.map((item) => {
        const { href, label, icon: Icon } = item;
        const on = isActive(active, item);
        return (
          <Link
            key={href}
            href={href}
            onClick={onPick}
            aria-current={on ? "page" : undefined}
            className={cn(
              "flex min-h-[40px] items-center gap-2.5 rounded-full px-3.5 py-2 text-[14.5px] font-medium no-underline transition-colors",
              on ? "bg-[#0b4a22] font-semibold text-white" : "text-black/70 hover:bg-[#0b4a22]/5 hover:text-black",
            )}
          >
            <Icon className="size-[18px] shrink-0" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

export function ConsoleShell({
  nav,
  user,
  children,
}: {
  nav: NavItem[];
  user: { id: string; displayName: string } | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname() ?? "/dashboard";
  const online = useOnline();
  const [open, setOpen] = useState(false);
  const title = nav.find((n) => isActive(pathname, n))?.label ?? APP.name;

  useEffect(() => { setOpen(false); }, [pathname]);

  return (
    <div className="min-h-screen bg-[#F5F5F5] text-black lg:grid lg:grid-cols-[256px_1fr]">
      <aside className="sticky top-0 hidden h-screen flex-col gap-0.5 overflow-y-auto px-3 py-[18px] lg:flex">
        <Brand />
        <NavLinks nav={nav} active={pathname} />
      </aside>

      {open && (
        <div className="fixed inset-0 z-[100] lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-[#0b4a22]/30" onClick={() => setOpen(false)} />
          <aside className="absolute left-0 top-0 flex h-full w-[280px] flex-col bg-[#F5F5F5] px-3 py-[18px] shadow-xl">
            <div className="flex items-start justify-between">
              <Brand />
              <button onClick={() => setOpen(false)} aria-label="Close menu" className="grid h-10 w-10 place-items-center rounded-full hover:bg-[#0b4a22]/5">
                <X className="size-5" />
              </button>
            </div>
            <NavLinks nav={nav} active={pathname} onPick={() => setOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-20 flex min-h-[60px] items-center gap-2.5 bg-[#F5F5F5]/85 px-4 py-2.5 backdrop-blur-md sm:px-7">
          <button onClick={() => setOpen(true)} aria-label="Open menu" className="grid h-10 w-10 place-items-center rounded-full hover:bg-[#0b4a22]/5 lg:hidden">
            <Menu className="size-5" />
          </button>
          <span className="truncate text-[15px] font-semibold tracking-[-0.01em]">{title}</span>
          <span className="flex-1" />
          <span className={cn("hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold sm:flex",
            online ? "bg-green-700/10 text-green-800" : "bg-amber-600/15 text-amber-800")}>
            <span className={cn("h-1.5 w-1.5 rounded-full", online ? "bg-green-700" : "bg-amber-600")} />
            {online ? "Online" : "Offline"}
          </span>
          {user && (
            <span className="hidden items-center gap-2 text-sm font-medium sm:flex">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-[#0f2a1a] text-[11px] font-semibold text-white">
                {user.displayName.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("")}
              </span>
              {user.displayName.split(" ")[0]}
            </span>
          )}
          <LogoutButton />
        </header>
        <main className="mx-auto w-full max-w-[1408px] space-y-4 px-4 pb-16 pt-2 sm:px-7">
          {!online && (
            <p className="rounded-2xl bg-amber-600/10 px-4 py-2.5 text-sm text-amber-900">
              Working offline: everything is saved on this device and shared with the team when the connection is back.
            </p>
          )}
          <CompanyBar />
          {children}
        </main>
      </div>
    </div>
  );
}
