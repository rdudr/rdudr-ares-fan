"use client";
// Live updates from ARES Console: one open connection that says when a company's data changed, so
// this app syncs at once and shows teammates' work without waiting. Read with fetch (not
// EventSource) so the app pass travels in the Authorization header, never in the address.
// Reconnects by itself (5 s, then slower) and stops while the device is offline.
import { CONSOLE_URL } from "@/lib/ares/console";

export type Change = { audit_id: string; app: string | null; what: "records" | "files" | "audit"; at: number };

export function listen(getToken: () => string | null, onChange: (c: Change) => void, onState?: (live: boolean) => void): () => void {
  let stopped = false;
  let ctrl: AbortController | null = null;
  let wait = 5000;

  const loop = async () => {
    while (!stopped) {
      const token = getToken();
      if (!token || !navigator.onLine) { onState?.(false); await sleep(5000); continue; }
      ctrl = new AbortController();
      try {
        const res = await fetch(`${CONSOLE_URL}/api/device/events`, {
          headers: { Authorization: `Bearer ${token}`, Accept: "text/event-stream" },
          signal: ctrl.signal, cache: "no-store",
        });
        if (!res.ok || !res.body) throw new Error(String(res.status));
        onState?.(true);
        wait = 5000;
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf("\n\n")) >= 0) {
            const block = buf.slice(0, i);
            buf = buf.slice(i + 2);
            const event = /^event: (.+)$/m.exec(block)?.[1];
            const data = /^data: (.+)$/m.exec(block)?.[1];
            if (event === "change" && data) { try { onChange(JSON.parse(data)); } catch { /* ignore a bad line */ } }
          }
        }
      } catch { /* dropped: reconnect */ }
      onState?.(false);
      if (!stopped) { await sleep(wait); wait = Math.min(wait * 2, 60000); }
    }
  };
  loop();
  return () => { stopped = true; ctrl?.abort(); };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
