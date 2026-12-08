"use client";
// ARES Console: the AR team's one login and the only home of the data. Its address is given to
// the build (NEXT_PUBLIC_ARES_API; api.arenergyservices.in otherwise).
// Every call carries the person's app pass (Authorization: Bearer); nothing else is trusted.
// The same code runs in the browser and in the Android app (both are this static app).
import { APP } from "@/lib/ares/app";

export const CONSOLE_URL = (process.env.NEXT_PUBLIC_ARES_API || "https://api.arenergyservices.in").replace(/\/+$/, "");

export class ConsoleError extends Error {
  constructor(message: string, public status: number, public code?: string) { super(message); }
  /** No connection (or the Console is down): the work stays on the device. */
  get offline() { return this.status === 0; }
}

/**
 * This build, sent with every call as X-ARES-App ("<app code> <version> <platform>"), so ARES
 * Console logs which app version saved each record. The version is set by the AR build server
 * (NEXT_PUBLIC_APP_VERSION, the same number as the APK); a local build reports "dev".
 */
function appBuild(): string {
  const version = /^\d+(\.\d+){1,3}$/.test(process.env.NEXT_PUBLIC_APP_VERSION || "") ? process.env.NEXT_PUBLIC_APP_VERSION! : "dev";
  const cap = typeof window !== "undefined" ? (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string } }).Capacitor : undefined;
  const platform = cap?.isNativePlatform?.() ? (cap.getPlatform?.() === "ios" ? "ios" : "android") : "web";
  return `${APP.code} ${version} ${platform}`;
}

let tokenSource: () => string | null = () => null;
let onSignedOut: () => void = () => {};
/** Wired once by lib/auth-store.ts, so this file does not depend on the store. */
export function wireConsole(getToken: () => string | null, signedOut: () => void) {
  tokenSource = getToken;
  onSignedOut = signedOut;
}

export async function consoleCall<T>(method: string, path: string, body?: unknown, opts: { token?: string | null; timeoutMs?: number } = {}): Promise<T> {
  const token = opts.token === undefined ? tokenSource() : opts.token;
  let res: Response;
  try {
    res = await fetch(`${CONSOLE_URL}${path}`, {
      method,
      headers: { "Content-Type": "application/json", "X-ARES-App": appBuild(), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 30000),
      cache: "no-store",
    });
  } catch {
    throw new ConsoleError("ARES Console is not reachable. Your work is kept on this device.", 0);
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
  if (!res.ok) {
    // Ended or expired pass: the person signs in again; their data stays on the device.
    if (res.status === 401 && token) onSignedOut();
    throw new ConsoleError(data.error || `ARES Console answered ${res.status}.`, res.status, data.code);
  }
  return data as T;
}

export type ConsoleUser = { id: string; name: string; login_id: string; role?: string };
export type Audit = { id: string; title: string; fy: string; status: string; site_name: string; industry_tag: string; work_type?: string | null; logo_file_id?: string | null };
type SignInReply = { token: string; user: ConsoleUser; must_change_pw: boolean; audits: Audit[] };

function deviceId(): string {
  const key = `${APP.storePrefix}-device-id`;
  try {
    let id = localStorage.getItem(key);
    if (!id) { id = `${APP.code}-${crypto.randomUUID()}`; localStorage.setItem(key, id); }
    return id;
  } catch { return `${APP.code}-unknown`; }
}

export const consoleSignIn = (loginId: string, password: string) =>
  consoleCall<SignInReply>("POST", "/api/device/login", { app: APP.code, login_id: loginId.trim().toLowerCase(), password, device_id: deviceId() }, { token: null, timeoutMs: 15000 });

/** Opened from ARES Console: the one-time code in ?launch= stands in for the password. */
export const consoleLaunch = (code: string) =>
  consoleCall<SignInReply>("POST", "/api/device/launch", { app: APP.code, code, device_id: deviceId() }, { token: null, timeoutMs: 15000 });
