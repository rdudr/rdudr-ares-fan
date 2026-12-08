// This app's identity in the ARES Console (AR Energy Services). The only kit file (lib/ares/*) that
// between apps, together with lib/ares/adapter.ts (how this app's data becomes Console records).
export const APP = {
  code: "blower",           // the app's code in ARES Console; never changes once data exists
  name: "Fan Flow",
  title: "Fan Flow · Fan Efficiency",
  storePrefix: "ar-blower",   // device storage names
} as const;
