"use client";

import { Building2, Fan, FileDown, LayoutDashboard, Sigma } from "lucide-react";
import { AuthGuard } from "@/components/auth-guard";
import { ConsoleShell, type NavItem } from "@/components/layout/console-shell";
import { CompanyGate } from "@/components/ares/company-gate";
import { useAuthStore } from "@/lib/auth-store";

// This app's pages (the frame itself is the same in every AR app).
const NAV: NavItem[] = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/company", label: "Company", icon: Building2 },
  { href: "/fans", label: "Fans", icon: Fan },
  { href: "/report", label: "Report (PDF / Excel)", icon: FileDown },
  { href: "/formulas", label: "Formulas", icon: Sigma },
];

export default function ConsoleLayout({ children }: { children: React.ReactNode }) {
  const displayName = useAuthStore((s) => s.displayName);
  const userId = useAuthStore((s) => s.userId);
  const user = userId ? { id: userId, displayName: displayName ?? userId } : null;

  return (
    <AuthGuard>
      <CompanyGate>
        <ConsoleShell nav={NAV} user={user}>
          {children}
        </ConsoleShell>
      </CompanyGate>
    </AuthGuard>
  );
}
