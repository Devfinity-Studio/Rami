import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import {
  MAX_DOCUMENT_SIZE_BYTES,
  isValidStorageKey,
  sanitizeFileName,
  verifyLocalStorageToken,
} from "@/server/lib/storage";

const LOCAL_STORAGE_ROOT = path.resolve(process.cwd(), ".rami-local-storage");

function resolveSafeTargetPath(storageKey: string): string | null {
  if (!isValidStorageKey(storageKey)) {
    return null;
  }

  const resolved = path.resolve(LOCAL_STORAGE_ROOT, storageKey);
  if (!resolved.startsWith(`${LOCAL_STORAGE_ROOT}${path.sep}`)) {
    return null;
  }
  return resolved;
}

export async function PUT(
  req: Request,
  context: { params: Promise<{ key: string }> },
) {
  const { key: rawKey } = await context.params;
  const storageKey = decodeURIComponent(rawKey);
  const targetPath = resolveSafeTargetPath(storageKey);

  if (!targetPath) {
    return NextResponse.json({ error: "Invalid storage key." }, { status: 400 });
  }

  const token = new URL(req.url).searchParams.get("token");
  if (!token) {
    return NextResponse.json({ error: "Missing storage token." }, { status: 401 });
  }

  let payload;
  try {
    payload = await verifyLocalStorageToken(token);
  } catch {
    return NextResponse.json(
      { error: "Invalid or expired storage token." },
      { status: 401 },
    );
  }

  if (payload.purpose !== "doc_put" || payload.storageKey !== storageKey) {
    return NextResponse.json({ error: "Token scope mismatch." }, { status: 403 });
  }

  const arrayBuffer = await req.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  if (buffer.byteLength === 0) {
    return NextResponse.json({ error: "Empty upload payload." }, { status: 400 });
  }

  const maxAllowed = Math.min(
    payload.maxBytes ?? MAX_DOCUMENT_SIZE_BYTES,
    MAX_DOCUMENT_SIZE_BYTES,
  );
  if (buffer.byteLength > maxAllowed) {
    return NextResponse.json(
      { error: "Payload exceeds maximum allowed file size." },
      { status: 413 },
    );
  }

  await mkdir(path.dirname(targetPath), { recursive: true });
  await writeFile(targetPath, buffer);
  await writeFile(
    `${targetPath}.meta.json`,
    JSON.stringify({
      mimeType: payload.mimeType ?? "application/octet-stream",
      size: buffer.byteLength,
    }),
    "utf8",
  );

  return NextResponse.json({
    ok: true,
    storageKey,
    bytes: buffer.byteLength,
  });
}

export async function GET(
  req: Request,
  context: { params: Promise<{ key: string }> },
) {
  const { key: rawKey } = await context.params;
  const storageKey = decodeURIComponent(rawKey);
  const targetPath = resolveSafeTargetPath(storageKey);

  if (!targetPath) {
    return NextResponse.json({ error: "Invalid storage key." }, { status: 400 });
  }

  const token = new URL(req.url).searchParams.get("token");
  if (!token) {
    return NextResponse.json({ error: "Missing storage token." }, { status: 401 });
  }

  let payload;
  try {
    payload = await verifyLocalStorageToken(token);
  } catch {
    return NextResponse.json(
      { error: "Invalid or expired storage token." },
      { status: 401 },
    );
  }

  if (payload.purpose !== "doc_get" || payload.storageKey !== storageKey) {
    return NextResponse.json({ error: "Token scope mismatch." }, { status: 403 });
  }

  let fileBuffer: Buffer;
  try {
    fileBuffer = await readFile(targetPath);
  } catch {
    return NextResponse.json({ error: "Document file not found." }, { status: 404 });
  }

  let mimeType = "application/octet-stream";
  try {
    const metaRaw = await readFile(`${targetPath}.meta.json`, "utf8");
    const meta = JSON.parse(metaRaw) as { mimeType?: string };
    if (meta.mimeType) {
      mimeType = meta.mimeType;
    }
  } catch {
    // Fallback to octet-stream when metadata sidecar is absent
  }

  const disposition = payload.disposition ?? "attachment";
  const fileName = sanitizeFileName(payload.fileName ?? "document");

  return new NextResponse(new Uint8Array(fileBuffer), {
    status: 200,
    headers: {
      "Content-Type": mimeType,
      "Content-Disposition": `${disposition}; filename="${fileName}"`,
      "Cache-Control": "no-store",
    },
  });
}
