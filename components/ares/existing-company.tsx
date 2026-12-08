"use client";
// "Use existing company details": what any AR app already saved for this audit, plus the client
// and plant as registered in ARES Console. One tap fills the company form (it stays editable), so
// nobody types the same company twice (ARES Console docs/DATA_SHARING.md (ARES Console docs) §4).
import { useState } from "react";
import { toast } from "sonner";
import { Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ares, useWork, type ProfileOffer, type SharedProfile } from "@/lib/ares/share";
import { CompanyLogo } from "@/components/ares/company-logo";

const APP_NAMES: Record<string, string> = {
survey: "BRIEF", motor: "Motor Pulse", heat: "Boiler & Fuel", textile: "Dye House", air: "Air Findings", pump: "Hydro Flow", cool: "Cool Zone", xmer: "Trafo Check", light: "Lux Survey", dryer: "Dryer Heat", blower: "Fan Flow", power: "Grid Lens",
};

export function ExistingCompany({ onUse }: { onUse: (p: SharedProfile) => void }) {
  const audit = useWork((s) => (s.mode === "audit" ? s.audit : null));
  const logo = useWork((s) => s.consoleProfile?.logo_file_id ?? (s.mode === "audit" ? s.audit?.logo_file_id : null));
  const [offers, setOffers] = useState<{ site: { name: string; client_name: string }; profiles: ProfileOffer[] } | null>(null);
  const [loading, setLoading] = useState(false);
  if (!audit) return null;

  const show = async () => {
    setLoading(true);
    try { setOffers(await ares.companyProfiles(audit.id)); }
    catch (e) { toast.error((e as Error).message); }
    finally { setLoading(false); }
  };
  const use = (p: SharedProfile) => {
    onUse(p);
    setOffers(null);
    toast.message("Details filled in. Check them, then save.");
  };

  return (
    <div className="space-y-3 md:col-span-2">
      <Button type="button" variant="secondary" onClick={show} disabled={loading} className="w-full gap-2 sm:w-auto">
        <Users className="size-4" /> {loading ? "Looking…" : "Use existing company details"}
      </Button>
      {offers && (
        <div className="space-y-2 rounded-2xl bg-[#0b4a22]/[0.04] p-3">
          <Offer title={offers.site.client_name} sub={`${offers.site.name} · as registered in ARES Console`} logo={logo}
            onClick={() => use({ companyName: offers.site.client_name, area: offers.site.name })} />
          {offers.profiles.map((o, i) => (
            <Offer key={i} title={String(o.profile.companyName)}
              sub={[o.profile.area, o.profile.district, o.profile.state].filter(Boolean).join(", ") +
                ` · saved in ${APP_NAMES[o.app] ?? o.app}${o.saved_by ? ` by ${o.saved_by}` : ""}, ${new Date(o.saved_at).toLocaleDateString("en-IN")}`}
              onClick={() => use(o.profile)} />
          ))}
          {offers.profiles.length === 0 && (
            <p className="px-1 text-xs text-neutral-600">No app has saved details for this company yet; only the Console name and plant are known.</p>
          )}
          <button type="button" onClick={() => setOffers(null)} className="px-1 text-xs font-semibold text-neutral-600 hover:text-black">Close</button>
        </div>
      )}
    </div>
  );
}

function Offer({ title, sub, onClick, logo }: { title: string; sub: string; onClick: () => void; logo?: string | null }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 rounded-xl border border-black/[0.08] bg-white p-3 text-left transition-colors hover:border-black/25">
      {logo !== undefined && <CompanyLogo fileId={logo} size={36} />}
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-black">{title}</span>
        <span className="block text-xs text-neutral-600">{sub}</span>
      </span>
    </button>
  );
}
