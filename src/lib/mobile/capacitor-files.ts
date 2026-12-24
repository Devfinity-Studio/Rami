import { Capacitor } from "@capacitor/core";

export function sanitizeFileName(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9._-]/g, "_");
  return cleaned.length > 0 ? cleaned : "document";
}

export async function openExternalOrBrowser(url: string): Promise<void> {
  if (typeof window === "undefined") {
    return;
  }

  if (Capacitor.isNativePlatform()) {
    const { Browser } = await import("@capacitor/browser");
    await Browser.open({ url });
    return;
  }

  window.open(url, "_blank", "noopener,noreferrer");
}

export async function saveAndShareFile(params: {
  fileName: string;
  base64Data: string;
  mimeType: string;
}): Promise<void> {
  if (typeof window === "undefined") {
    return;
  }

  const safeName = sanitizeFileName(params.fileName);

  if (Capacitor.isNativePlatform()) {
    const [{ Filesystem, Directory }, { Share }] = await Promise.all([
      import("@capacitor/filesystem"),
      import("@capacitor/share"),
    ]);

    const writeResult = await Filesystem.writeFile({
      path: safeName,
      data: params.base64Data,
      directory: Directory.Cache,
    });

    await Share.share({
      title: safeName,
      url: writeResult.uri,
      dialogTitle: "Save or Share File",
    });
    return;
  }

  const binaryString = atob(params.base64Data);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i += 1) {
    bytes[i] = binaryString.charCodeAt(i);
  }

  const blob = new Blob([bytes], { type: params.mimeType });
  const objectUrl = URL.createObjectURL(blob);

  try {
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = safeName;
    anchor.rel = "noopener noreferrer";
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
