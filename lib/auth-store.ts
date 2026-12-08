"use client";
// Who is signed in on this device. The AR team has one login, kept in ARES Console: this app asks
// the Console directly (the same in the browser and in the Android app) and keeps the app pass it
// gets back for sharing data. No password is ever stored, and none is written in this code.
//
// Offline: after someone has signed in online on this device, a PBKDF2 check value of their password
// (salted, 210 000 rounds, never the password itself) is kept here, so the same person can sign in
// again with no signal on a plant floor. Nobody who has never signed in here online can. An offline
// sign-in keeps the person's unexpired app pass from their last online sign-in, so their work still
// reaches the team when the signal comes back.
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { APP } from "@/lib/ares/app";
import { consoleCall, consoleLaunch, consoleSignIn, wireConsole, ConsoleError, type Audit } from "@/lib/ares/console";

const STORE_NAME = `${APP.storePrefix}-auth`;
const OFFLINE_KEY = `${STORE_NAME}-offline-check`;
const ROUNDS = 210_000;
const SESSION_MS = 12 * 60 * 60 * 1000;   // the app asks for the password again after 12 h
const PASS_MS = 7 * 24 * 60 * 60 * 1000;  // the Console's app pass lasts 7 days

type OfflineCheck = { name: string; salt: string; hash: string; token?: string | null; tokenAt?: number };

const b64 = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derive(password: string, salt: Uint8Array): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: ROUNDS }, key, 256);
  return b64(bits);
}
function readChecks(): Record<string, OfflineCheck> {
  try { return JSON.parse(localStorage.getItem(OFFLINE_KEY) || "{}"); } catch { return {}; }
}
function writeChecks(c: Record<string, OfflineCheck>) {
  try { localStorage.setItem(OFFLINE_KEY, JSON.stringify(c)); } catch { /* offline sign-in simply stays unavailable */ }
}

/** People who have signed in on this device before (for one-tap Login ID on the sign-in screen). */
export function knownAccounts(): { loginId: string; name: string }[] {
  return Object.entries(readChecks()).map(([loginId, c]) => ({ loginId, name: c.name || loginId })).sort((x, y) => x.name.localeCompare(y.name));
}
/** Forget someone on this device: their offline sign-in check goes too. */
export function forgetAccount(loginId: string) {
  const c = readChecks();
  delete c[loginId];
  writeChecks(c);
}

export type SignInResult = { ok: true; offline: boolean; audits: Audit[] } | { ok: false; error: string };

type AuthState = {
  userId: string | null;
  displayName: string | null;
  loggedInAt: number | null;
  consoleToken: string | null;
  /** Login ID + password: ARES Console when online, the offline check otherwise. */
  signIn: (loginId: string, password: string) => Promise<SignInResult>;
  /** Opened from ARES Console with a one-time code. */
  signInWithLaunch: (code: string) => Promise<SignInResult>;
  /** Ends the app pass on the Console too (when online). The data on the device is not touched. */
  logout: () => Promise<void>;
  isAuthenticated: () => boolean;
};

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      userId: null,
      displayName: null,
      loggedInAt: null,
      consoleToken: null,

      signIn: async (loginId, password) => {
        const id = loginId.trim().toLowerCase();
        if (!id || !password) return { ok: false, error: "Enter your Login ID and password." };
        try {
          const r = await consoleSignIn(id, password);
          if (r.must_change_pw) return { ok: false, error: "Please sign in once at ops.arenergyservices.in to set your own password, then sign in here with it." };
          try {
            const salt = crypto.getRandomValues(new Uint8Array(16));
            const checks = readChecks();
            checks[r.user.login_id] = { name: r.user.name, salt: b64(salt), hash: await derive(password, salt), token: r.token, tokenAt: Date.now() };
            writeChecks(checks);
          } catch { /* offline sign-in simply stays unavailable */ }
          set({ userId: r.user.login_id, displayName: r.user.name, loggedInAt: Date.now(), consoleToken: r.token });
          return { ok: true, offline: false, audits: r.audits };
        } catch (e) {
          // A "no" from the Console (wrong password, locked, paused) is final: no offline fallback.
          if (!(e instanceof ConsoleError) || !e.offline) return { ok: false, error: (e as Error).message };
        }
        const c = readChecks()[id];
        if (!c) return { ok: false, error: "No connection, and this Login ID has not signed in on this device before. Connect once to sign in." };
        let match = false;
        try { match = (await derive(password, unb64(c.salt))) === c.hash; } catch { match = false; }
        if (!match) return { ok: false, error: "Login ID or password is not correct." };
        const token = c.token && c.tokenAt && Date.now() - c.tokenAt < PASS_MS ? c.token : null;
        set({ userId: id, displayName: c.name, loggedInAt: Date.now(), consoleToken: token });
        return { ok: true, offline: true, audits: [] };
      },

      signInWithLaunch: async (code) => {
        try {
          const r = await consoleLaunch(code);
          set({ userId: r.user.login_id, displayName: r.user.name, loggedInAt: Date.now(), consoleToken: r.token });
          return { ok: true, offline: false, audits: r.audits };
        } catch (e) {
          return { ok: false, error: (e as Error).message };
        }
      },

      logout: async () => {
        const { consoleToken, userId } = get();
        if (consoleToken) await consoleCall("POST", "/api/device/logout", {}, { token: consoleToken, timeoutMs: 5000 }).catch(() => {});
        if (userId) { const checks = readChecks(); if (checks[userId]) { checks[userId].token = null; writeChecks(checks); } }
        set({ userId: null, displayName: null, loggedInAt: null, consoleToken: null });
      },

      isAuthenticated: () => {
        const { userId, loggedInAt } = get();
        return !!userId && !!loggedInAt && Date.now() - loggedInAt < SESSION_MS;
      },
    }),
    { name: STORE_NAME, storage: createJSONStorage(() => localStorage) },
  ),
);

// The Console calls take the pass from here; a pass the Console no longer accepts is dropped
// (the person keeps working on the device and is asked to sign in again to share).
wireConsole(
  () => useAuthStore.getState().consoleToken,
  () => useAuthStore.setState({ consoleToken: null }),
);
