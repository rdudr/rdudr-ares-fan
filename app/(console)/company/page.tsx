"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { useAppStore } from "@/lib/store";
import { Building2 } from "lucide-react";
import { useWork } from "@/lib/ares/share";
import { ExistingCompany } from "@/components/ares/existing-company";
import { ConsoleCompany } from "@/components/ares/console-company";

export default function CompanyPage() {
  const [loading, setLoading] = useState(false);
  const profile = useAppStore((state) => state.profile);
  const setProfile = useAppStore((state) => state.setProfile);
  const audit = useWork((s) => (s.mode === "audit" ? s.audit : null));

  const [form, setForm] = useState({
    companyName: "",
    area: "",
    district: "",
    state: "",
    pincode: "",
    overallConsumption: "",
  });

  // Sync form with store
  useEffect(() => {
    if (profile) {
      setForm({
        companyName: profile.companyName || "",
        area: profile.area || "",
        district: profile.district || "",
        state: profile.state || "",
        pincode: profile.pincode || "",
        overallConsumption: profile.overallConsumption?.toString() || "",
      });
    }
  }, [profile]);

  async function save() {
    if (!form.companyName) {
      return toast.error("Company name is needed.");
    }
    setLoading(true);
    try {
      setProfile({
        id: profile?.id || crypto.randomUUID(),
        companyName: form.companyName,
        area: form.area,
        district: form.district,
        state: form.state,
        pincode: form.pincode,
        overallConsumption: parseFloat(form.overallConsumption) || 0,
        updatedAt: new Date().toISOString(),
      });
      toast.success(audit ? "Plant profile saved and shared with the team" : "Plant profile saved on this device");
    } catch (err: any) {
      toast.error(err.message || "Failed to save details");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card className="bg-white border-black/10 backdrop-blur-md">
        <CardHeader className="flex flex-row items-center gap-2">
          <Building2 className="size-5 text-violet-700" />
          <CardTitle>Plant Site Setup</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-6 md:grid-cols-2">
          <ConsoleCompany />
          <ExistingCompany onUse={(p) => setForm((f) => ({
            ...f,
            ...Object.fromEntries(Object.entries(p).filter(([, v]) => v != null && v !== "").map(([k, v]) => [k, String(v)])),
          }))} />

          <div className="space-y-2">
            <Label htmlFor="companyName">Company Name <span className="text-red-500">*</span></Label>
            <Input 
              id="companyName"
              placeholder="Company name as registered" 
              value={form.companyName} 
              onChange={(e) => setForm({ ...form, companyName: e.target.value })} 
            />
          </div>


          <div className="space-y-2">
            <Label htmlFor="district">District</Label>
            <Input 
              id="district"
              placeholder="e.g. Ahmedabad" 
              value={form.district} 
              onChange={(e) => setForm({ ...form, district: e.target.value })} 
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="state">State</Label>
            <Input 
              id="state"
              placeholder="e.g. Gujarat" 
              value={form.state} 
              onChange={(e) => setForm({ ...form, state: e.target.value })} 
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="pincode">Pincode</Label>
            <Input 
              id="pincode"
              placeholder="e.g. 382355" 
              value={form.pincode} 
              onChange={(e) => setForm({ ...form, pincode: e.target.value })} 
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="overallConsumption">Overall Consumption (kWh / Month)</Label>
            <Input 
              id="overallConsumption"
              type="number"
              placeholder="e.g. 24000" 
              value={form.overallConsumption} 
              onChange={(e) => setForm({ ...form, overallConsumption: e.target.value })} 
            />
          </div>

          <div className="md:col-span-2 pt-4 border-t border-black/10 flex justify-end">
            <Button onClick={save} disabled={loading} className="px-6">
              {loading ? "Saving..." : "Save Plant Details"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

