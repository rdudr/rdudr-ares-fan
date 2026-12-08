import type { NextConfig } from "next";

// One static app for the browser and the Android APK (Capacitor): no app server, all data goes to
// the ARES Console. `next build` writes the site to out/, which the AR server serves as files.
const nextConfig: NextConfig = {
  output: "export",
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || undefined,
  trailingSlash: true,
  images: { unoptimized: true },
};

export default nextConfig;
