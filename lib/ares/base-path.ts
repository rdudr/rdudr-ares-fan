// The web build on the AR server lives under /field/<app>/ (NEXT_PUBLIC_BASE_PATH at build time).
// Next adds it to links and its own files; pictures given as "/x.png" go through asset().
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || "";
export const asset = (p: string) => `${BASE_PATH}${p}`;
