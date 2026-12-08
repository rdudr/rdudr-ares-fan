// What the AR build scripts read (scripts/web-build.mjs, scripts/android-apk.mjs). The code never
// changes once data exists under it (PLATFORM_RULES.md §3).
export const APP = {
  code: "blower",
  name: "Fan Flow",
  apk: "ar-fan-flow",
  tagline: "Fans and blowers: duct traverse, flow, pressure rise, air power and fan efficiency, thermal image",
} as const;
