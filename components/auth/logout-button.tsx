"use client";
// Sign out. Work is sent to the team first (when online). The person can keep this device's copy
// (to carry on later) or clear it, which is only allowed once everything has reached the team.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAppStore } from "@/lib/store";
import { useAuthStore } from "@/lib/auth-store";
import { quietly, syncNow, unsentCount, useWork } from "@/lib/ares/share";
import { clearPhotoQueue } from "@/lib/ares/photos";

export function LogoutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const logout = useAuthStore((s) => s.logout);
  const wipeData = useAppStore((s) => s.wipeData);

  const lastSync = async () => {
    if (useWork.getState().mode !== "audit" || !navigator.onLine) return;
    try { await syncNow(); } catch { /* the work stays on this device */ }
  };

  const finish = async (clear: boolean) => {
    setBusy(true);
    await lastSync();
    if (clear) {
      const n = unsentCount();
      if (n > 0) {
        setBusy(false);
        return void toast.error(`${n} change(s) have not reached the team yet, so nothing was cleared. Connect to the internet and try again, or keep the data and sign out.`);
      }
    }
    await logout();
    if (clear) { useWork.getState().clear(); quietly(() => wipeData()); await clearPhotoQueue(); }
    setBusy(false);
    setAsking(false);
    router.push("/login");
  };

  return (
    <>
      <Button type="button" variant="secondary" size="sm" onClick={() => setAsking(true)} disabled={busy} className="gap-1.5">
        <LogOut className="size-4" />
        <span className="hidden sm:inline">Sign out</span>
      </Button>

      {asking && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-[#0b4a22]/30 px-4" role="dialog" aria-modal="true" aria-labelledby="signout-t">
          <div className="w-full max-w-sm space-y-4 rounded-[24px] bg-white p-6 shadow-xl">
            <div>
              <h3 id="signout-t" className="text-lg font-semibold">Sign out?</h3>
              <p className="mt-1 text-sm text-neutral-600">Your work is sent to the team first when there is a connection.</p>
            </div>
            <div className="flex flex-col gap-2">
              <Button onClick={() => finish(false)} disabled={busy}>Sign out, keep this device&apos;s data</Button>
              <Button variant="secondary" onClick={() => finish(true)} disabled={busy} className="text-red-700">
                Sign out and clear this device
              </Button>
              <Button variant="ghost" onClick={() => setAsking(false)} disabled={busy}>Cancel</Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
