import type { CapacitorConfig } from '@capacitor/cli';

// The Android app is the same static site as the web version (out/). It talks to ARES Console only,
// over HTTPS; nothing else may be loaded or navigated to.
const config: CapacitorConfig = {
  appId: 'com.arenterprise.fanflow',
  appName: "Fan Flow",
  webDir: 'out',
  server: {
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
  },
};

export default config;
