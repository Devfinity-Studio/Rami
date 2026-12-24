import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { SignJWT, jwtVerify } from "jose";
import { env } from "@/env";

export const ALLOWED_DOCUMENT_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type AllowedDocumentMimeType =
  (typeof ALLOWED_DOCUMENT_MIME_TYPES)[number];

export const MAX_DOCUMENT_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const PRESIGNED_PUT_TTL_SECONDS = 300;
export const PRESIGNED_GET_TTL_SECONDS = 120;

export type ExpiryBucket = "expired" | "7d" | "15d" | "30d" | "valid" | "none";

export function validateDocumentUpload(input: {
  mimeType: string;
  fileSizeBytes: number;
  fileName: string;
}): { ok: true } {
  if (!input.fileName || input.fileName.trim().length === 0) {
    throw new Error("File name is required.");
  }

  if (
    !ALLOWED_DOCUMENT_MIME_TYPES.includes(
      input.mimeType as AllowedDocumentMimeType,
    )
  ) {
    throw new Error(
      `Unsupported file type "${input.mimeType}". Allowed types: PDF, JPEG, PNG, WEBP.`,
    );
  }

  if (
    !Number.isFinite(input.fileSizeBytes) ||
    input.fileSizeBytes <= 0 ||
    input.fileSizeBytes > MAX_DOCUMENT_SIZE_BYTES
  ) {
    throw new Error("File size must be between 1 byte and 10 MB.");
  }

  return { ok: true };
}

export function sanitizeFileName(fileName: string): string {
  const base = fileName
    .trim()
    .replaceAll(/[/\\]/g, "_")
    .replaceAll("..", "_")
    .replaceAll(/[^a-zA-Z0-9._-]/g, "_");
  return base.slice(0, 120) || "document";
}

export function buildDocumentStorageKey(
  employeeId: string,
  fileName: string,
): string {
  const safeName = sanitizeFileName(fileName);
  return `documents/${employeeId}/${crypto.randomUUID()}-${safeName}`;
}

export function isValidStorageKey(key: string): boolean {
  if (!key || key.startsWith("/") || key.includes("..") || key.includes("\\")) {
    return false;
  }
  return /^[a-zA-Z0-9._/-]+$/.test(key);
}

export function isS3Configured(): boolean {
  return Boolean(
    env.S3_BUCKET && env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY,
  );
}

function getS3Client(): S3Client {
  return new S3Client({
    region: env.S3_REGION || "auto",
    endpoint: env.S3_ENDPOINT || undefined,
    forcePathStyle: Boolean(env.S3_ENDPOINT),
    credentials: {
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY,
    },
  });
}

async function getLocalSigningSecret(): Promise<Uint8Array> {
  if (env.STORAGE_SIGNING_SECRET && env.STORAGE_SIGNING_SECRET.length >= 32) {
    return new TextEncoder().encode(env.STORAGE_SIGNING_SECRET);
  }
  const digest = await globalThis.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`rami:local-storage-signing:${env.AUTH_JWT_SECRET}`),
  );
  return new Uint8Array(digest);
}

export interface LocalStorageTokenPayload {
  purpose: "doc_put" | "doc_get";
  storageKey: string;
  mimeType?: string;
  maxBytes?: number;
  fileName?: string;
  disposition?: "inline" | "attachment";
}

export async function verifyLocalStorageToken(
  token: string,
): Promise<LocalStorageTokenPayload> {
  const { payload } = await jwtVerify(token, await getLocalSigningSecret(), {
    algorithms: ["HS256"],
  });

  if (
    (payload.purpose !== "doc_put" && payload.purpose !== "doc_get") ||
    typeof payload.storageKey !== "string"
  ) {
    throw new Error("Invalid storage token payload.");
  }

  return {
    purpose: payload.purpose,
    storageKey: payload.storageKey,
    mimeType: typeof payload.mimeType === "string" ? payload.mimeType : undefined,
    maxBytes: typeof payload.maxBytes === "number" ? payload.maxBytes : undefined,
    fileName: typeof payload.fileName === "string" ? payload.fileName : undefined,
    disposition:
      payload.disposition === "inline" || payload.disposition === "attachment"
        ? payload.disposition
        : undefined,
  };
}

export async function createPresignedUploadUrl(params: {
  storageKey: string;
  mimeType: string;
  fileSizeBytes: number;
}): Promise<string> {
  if (isS3Configured()) {
    const client = getS3Client();
    const command = new PutObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: params.storageKey,
      ContentType: params.mimeType,
      ContentLength: params.fileSizeBytes,
    });
    return getSignedUrl(client, command, {
      expiresIn: PRESIGNED_PUT_TTL_SECONDS,
    });
  }

  const token = await new SignJWT({
    purpose: "doc_put",
    storageKey: params.storageKey,
    mimeType: params.mimeType,
    maxBytes: params.fileSizeBytes,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${PRESIGNED_PUT_TTL_SECONDS}s`)
    .sign(await getLocalSigningSecret());

  return `/api/documents/local/${encodeURIComponent(params.storageKey)}?token=${encodeURIComponent(token)}`;
}

export async function createPresignedDownloadUrl(params: {
  storageKey: string;
  fileName: string;
  disposition: "inline" | "attachment";
}): Promise<string> {
  const safeFileName = sanitizeFileName(params.fileName);

  if (isS3Configured()) {
    const client = getS3Client();
    const command = new GetObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: params.storageKey,
      ResponseContentDisposition: `${params.disposition}; filename="${safeFileName}"`,
    });
    return getSignedUrl(client, command, {
      expiresIn: PRESIGNED_GET_TTL_SECONDS,
    });
  }

  const token = await new SignJWT({
    purpose: "doc_get",
    storageKey: params.storageKey,
    fileName: safeFileName,
    disposition: params.disposition,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${PRESIGNED_GET_TTL_SECONDS}s`)
    .sign(await getLocalSigningSecret());

  return `/api/documents/local/${encodeURIComponent(params.storageKey)}?token=${encodeURIComponent(token)}`;
}

export function getDaysUntilExpiry(
  expiresAt: Date | null,
  now: Date = new Date(),
): number | null {
  if (!expiresAt) {
    return null;
  }

  const nowUtcDay = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  const expUtcDay = Date.UTC(
    expiresAt.getUTCFullYear(),
    expiresAt.getUTCMonth(),
    expiresAt.getUTCDate(),
  );

  return Math.floor((expUtcDay - nowUtcDay) / 86_400_000);
}

export function classifyExpiryBucket(
  expiresAt: Date | null,
  now: Date = new Date(),
): ExpiryBucket {
  const days = getDaysUntilExpiry(expiresAt, now);
  if (days === null) {
    return "none";
  }
  if (days < 0) {
    return "expired";
  }
  if (days <= 7) {
    return "7d";
  }
  if (days <= 15) {
    return "15d";
  }
  if (days <= 30) {
    return "30d";
  }
  return "valid";
}
