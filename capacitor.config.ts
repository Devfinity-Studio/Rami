import type { CapacitorConfig } from "@capacitor/cli";

const serverUrl =
  process.env.CAPACITOR_SERVER_URL ??
  process.env.NEXT_PUBLIC_APP_URL ??
  "http://10.0.2.2:3000";

if (
  process.env.CAPACITOR_RELEASE === "true" &&
  !serverUrl.startsWith("https://")
) {
  throw new Error(
    "CAPACITOR_SERVER_URL must use https:// when CAPACITOR_RELEASE=true.",
  );
}

function getAllowedHostname(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "10.0.2.2";
  }
}

const hostname = getAllowedHostname(serverUrl);

const config: CapacitorConfig = {
  appId: "com.rami.ops",
  appName: "Rami Operations",
  webDir: "out",
  server: {
    url: serverUrl,
    errorPath: "error.html",
    cleartext: serverUrl.startsWith("http://"),
    androidScheme: "https",
    allowNavigation: [hostname],
  },
  plugins: {
    BackgroundGeolocation: {},
  },
};

export default config;
