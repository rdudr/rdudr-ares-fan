"use client";
import { asset } from "@/lib/ares/base-path";
// Sign-in with the AR team's one login (ARES Console). Online it asks the Console; with no signal,
// someone who has signed in on this device before can still sign in (lib/auth-store.ts).
// Opened from ARES Console (?launch=<one-time code>[&audit=<id>]) it signs in straight away.
// Fast on a phone: people who signed in here before are one tap, the last Login ID is remembered,
// and the password box has show / hide and a Caps Lock warning.
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowRight, Eye, EyeOff, Loader2, Lock, Wifi, WifiOff, X } from "lucide-react";
import { useAuthStore, knownAccounts, forgetAccount } from "@/lib/auth-store";
import { APP } from "@/lib/ares/app";
import { CONSOLE_URL } from "@/lib/ares/console";

const LAST_ID = `${APP.storePrefix}-last-login-id`;
const readLast = () => { try { return localStorage.getItem(LAST_ID) || ""; } catch { return ""; } };
const writeLast = (v: string) => { try { if (v) localStorage.setItem(LAST_ID, v); else localStorage.removeItem(LAST_ID); } catch { /* not remembered */ } };
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
// "Lighting · Lighting System Efficiency": the name, then what the app does.
const [APP_NAME, APP_WHAT] = (() => { const [a, ...b] = APP.title.split(" · "); return [a, b.join(" · ")]; })();

const field = "h-12 w-full rounded-2xl border border-black/15 bg-white px-4 text-[16px] text-black placeholder:text-neutral-400 transition-[border-color,box-shadow] hover:border-black/35 focus-visible:border-black focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0f2a1a]/10";

export default function LoginPage() {
  const router = useRouter();
  const signIn = useAuthStore((s) => s.signIn);
  const signInWithLaunch = useAuthStore((s) => s.signInWithLaunch);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const [online, setOnline] = useState(true);
  const [accounts, setAccounts] = useState<{ loginId: string; name: string }[]>([]);
  const launched = useRef(false);
  const pwRef = useRef<HTMLInputElement>(null);
  const idRef = useRef<HTMLInputElement>(null);

  // Device state is read once the page is in the browser (it is a static page).
  useEffect(() => {
    const last = readLast();
    const list = knownAccounts();
    queueMicrotask(() => {
      setOnline(navigator.onLine);
      setAccounts(list);
      if (last) { setLoginId(last); pwRef.current?.focus(); } else idRef.current?.focus();
    });
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);

  // Opened from ARES Console with a one-time code; otherwise go straight in when already signed in.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const code = q.get("launch");
    if (!code) { if (isAuthenticated()) router.replace("/dashboard"); return; }
    if (launched.current) return;
    launched.current = true;
    const audit = q.get("audit");
    try {
      if (audit) sessionStorage.setItem("ares-audit", audit);
      else sessionStorage.removeItem("ares-audit");
    } catch { /* the company is simply asked for */ }
    window.history.replaceState(null, "", window.location.pathname); // the code never stays in the address bar
    queueMicrotask(() => setBusy(true));
    signInWithLaunch(code).then((r) => {
      setBusy(false);
      if (!r.ok) { setError(r.error); return; }
      toast.success("Signed in from ARES Console");
      router.replace("/dashboard");
    });
  }, [isAuthenticated, router, signInWithLaunch]);

  const pick = (id: string) => { setLoginId(id); setError(null); setPassword(""); pwRef.current?.focus(); };
  const forget = (id: string) => {
    if (!window.confirm("Remove this person from this device? They can sign in again any time.")) return;
    forgetAccount(id);
    setAccounts(knownAccounts());
    if (readLast() === id) writeLast("");
    if (loginId === id) { setLoginId(""); idRef.current?.focus(); }
  };

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const r = await signIn(loginId, password);
    setBusy(false);
    if (!r.ok) { setError(r.error); setShake((n) => n + 1); setPassword(""); pwRef.current?.focus(); return; }
    writeLast(remember ? loginId.trim().toLowerCase() : "");
    toast.success(r.offline ? "Signed in (offline). Your work will be shared when you are back online." : "Signed in");
    router.push("/dashboard");
  }
  const capsCheck = (e: React.KeyboardEvent) => setCaps(e.getModifierState?.("CapsLock") ?? false);

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#F5F5F5] px-4 py-6 sm:py-10">
      <div className="w-full max-w-[440px] space-y-4">
        {/* The app's own logo, AR, and the connection */}
        <header className="relative overflow-hidden rounded-[28px] bg-[#0f2a1a] p-5 text-white shadow-[0_18px_50px_rgba(8,30,16,0.22)]">
          <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-[radial-gradient(circle,rgba(255,196,0,0.18),transparent_65%)]" />
          <div className="pointer-events-none absolute -bottom-20 -left-10 h-56 w-56 rounded-full bg-[radial-gradient(circle,rgba(150,130,255,0.28),transparent_65%)]" />
          <div className="relative flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-[12px] font-semibold text-white/75">
              <img src={asset("/brand/ares-mark.png")} alt="" className="h-7 w-7 rounded-lg bg-white object-contain p-0.5" />
              AR Energy Services
            </span>
            <span className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold ${online ? "bg-emerald-400/15 text-emerald-200" : "bg-amber-400/20 text-amber-100"}`}>
              {online ? <Wifi className="size-3.5" /> : <WifiOff className="size-3.5" />}{online ? "Online" : "Offline"}
            </span>
          </div>
          <div className="relative mt-5 flex items-center gap-4">
            <img src={asset("/logo.png")} alt="" className="h-16 w-16 shrink-0 rounded-2xl bg-white object-contain shadow-lg" />
            <div className="min-w-0">
              <h1 className="truncate text-[26px] font-semibold leading-tight tracking-[-0.035em]">{APP_NAME}</h1>
              {APP_WHAT && <p className="text-[14px] text-white/75">{APP_WHAT}</p>}
            </div>
          </div>
        </header>

        <form key={shake} onSubmit={onSubmit} aria-busy={busy}
          className={`space-y-4 rounded-[28px] border border-black/[0.06] bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_24px_60px_rgba(8,30,16,0.07)] ${shake ? "ares-shake" : ""}`}>
          <div>
            <h2 className="text-[22px] font-semibold tracking-[-0.03em]">Sign in</h2>
            <p className="mt-1 text-sm text-neutral-600">Your ARES Console login, the same in every AR app.</p>
          </div>

          {!online && (
            <p className="flex items-start gap-2 rounded-2xl bg-amber-600/10 px-3 py-2.5 text-sm text-amber-900">
              <WifiOff className="mt-0.5 size-4 shrink-0" />
              No connection: only people who have signed in on this device before can sign in now.
            </p>
          )}

          {accounts.length > 0 && (
            <div className="space-y-2">
              <p className="text-[13px] font-medium text-neutral-600">Signed in on this device before</p>
              <div className="flex flex-wrap gap-2">
                {accounts.map((a) => (
                  <span key={a.loginId} className={`inline-flex items-center rounded-full border transition-colors ${loginId === a.loginId ? "border-black bg-[#0b4a22] text-white" : "border-black/15 bg-white hover:border-black/40"}`}>
                    <button type="button" onClick={() => pick(a.loginId)} className="flex items-center gap-2 py-1 pl-1 pr-2 text-[14px] font-medium">
                      <span className={`grid h-7 w-7 place-items-center rounded-full text-[11px] font-semibold ${loginId === a.loginId ? "bg-white text-black" : "bg-[#0f2a1a] text-white"}`}>{initials(a.name)}</span>
                      {a.name.replace(/^(Mr|Ms|Mrs|Dr)\.?\s+/i, "").split(" ")[0]}
                    </button>
                    <button type="button" onClick={() => forget(a.loginId)} aria-label={`Remove ${a.name} from this device`}
                      className="mr-1 grid h-6 w-6 place-items-center rounded-full opacity-50 hover:bg-[#0b4a22]/10 hover:opacity-100">
                      <X className="size-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}

          <label className="block space-y-1.5">
            <span className="text-[13px] font-medium text-neutral-700">Login ID</span>
            <input ref={idRef} className={field} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false}
              enterKeyHint="next" placeholder="Your Login ID" value={loginId}
              onChange={(e) => { setLoginId(e.target.value); setError(null); }}
              onKeyDown={(e) => { if (e.key === "Enter" && loginId && !password) { e.preventDefault(); pwRef.current?.focus(); } }} required />
          </label>

          <label className="block space-y-1.5">
            <span className="text-[13px] font-medium text-neutral-700">Password</span>
            <span className="relative block">
              <input ref={pwRef} className={`${field} pr-14`} type={show ? "text" : "password"} autoComplete="current-password" enterKeyHint="go"
                value={password} onChange={(e) => { setPassword(e.target.value); setError(null); }}
                onKeyDown={capsCheck} onKeyUp={capsCheck} onBlur={() => setCaps(false)} required />
              <button type="button" onClick={() => { setShow(!show); pwRef.current?.focus(); }} aria-label={show ? "Hide password" : "Show password"} aria-pressed={show}
                className="absolute right-1.5 top-1/2 grid h-9 w-11 -translate-y-1/2 place-items-center rounded-xl text-neutral-500 hover:bg-[#0b4a22]/5 hover:text-black">
                {show ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
              </button>
            </span>
            {caps && <span className="block text-[12.5px] font-semibold text-amber-700" role="status">Caps Lock is on</span>}
          </label>

          <label className="flex cursor-pointer select-none items-center gap-2 text-[14px] text-neutral-700">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="size-4 accent-black" />
            Remember my Login ID on this device
          </label>

          {error && <p role="alert" className="rounded-2xl bg-red-600/[0.08] px-3.5 py-2.5 text-sm font-medium text-red-800">{error}</p>}

          <button type="submit" disabled={busy}
            className="group flex h-[52px] w-full items-center justify-between rounded-full bg-[#0b4a22] pl-6 pr-1.5 text-[15.5px] font-semibold text-white transition-[transform,background-color] hover:bg-[#083a1a] active:scale-[0.98] disabled:opacity-60">
            {busy ? "Signing in…" : "Sign in"}
            <span className="grid h-10 w-10 place-items-center rounded-full bg-white text-black transition-transform group-hover:translate-x-0.5">
              {busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowRight className="size-4" />}
            </span>
          </button>

          <div className="flex items-center gap-3 text-[12px] text-neutral-500">
            <span className="h-px flex-1 bg-[#0b4a22]/10" /> or <span className="h-px flex-1 bg-[#0b4a22]/10" />
          </div>
          <a href="https://ops.arenergyservices.in/" className="flex h-11 w-full items-center justify-center gap-2 rounded-full border border-black/15 text-[14px] font-semibold text-black transition-colors hover:border-black/40 hover:bg-[#0b4a22]/[0.02]">
            <img src={asset("/brand/ares-mark.png")} alt="" className="h-5 w-5 object-contain" /> Open from ARES Console, no typing
          </a>

          <p className="flex items-start gap-2 border-t border-black/[0.07] pt-4 text-[12.5px] leading-relaxed text-neutral-500">
            <Lock className="mt-0.5 size-3.5 shrink-0 text-emerald-700" />
            Encrypted connection. No password is kept on this device; offline sign-in uses a one-way check.
          </p>
        </form>

        <p className="text-center text-xs leading-relaxed text-neutral-600">
          New here or forgot your password? Ask the AR Super Admin to reset it, then set your own at ops.arenergyservices.in.
          <br />© {new Date().getFullYear()} AR Energy Services · For authorised team members
        </p>
      </div>
    </div>
  );
}
