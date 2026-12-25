import { NextResponse } from "next/server";
import { getAuthContext } from "@/server/auth/context";
import {
  getNeonFilesClient,
  isS3Configured,
  isValidStorageKey,
} from "@/server/lib/storage";

export async function GET(
  req: Request,
  context: { params: Promise<{ key: string[] }> },
) {
  try {
    const user = await getAuthContext(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { key } = await context.params;
    const storageKey = key.join("/");
    if (!isValidStorageKey(storageKey)) {
      return NextResponse.json({ error: "Invalid object key" }, { status: 400 });
    }

    if (!isS3Configured()) {
      return NextResponse.json(
        { error: "Object storage is not configured" },
        { status: 503 },
      );
    }

    const files = getNeonFilesClient();
    const file = await files.download(storageKey);
    const bytes = await file.arrayBuffer();

    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": file.type || "application/octet-stream",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch {
    return NextResponse.json({ error: "Object not found" }, { status: 404 });
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ key: string[] }> },
) {
  try {
    const user = await getAuthContext(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { key } = await context.params;
    const folder = key.join("/") || "objects";
    if (!isValidStorageKey(folder)) {
      return NextResponse.json({ error: "Invalid folder key" }, { status: 400 });
    }

    if (!isS3Configured()) {
      return NextResponse.json(
        { error: "Object storage is not configured" },
        { status: 503 },
      );
    }

    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Expected 'file' in multipart form data." },
        { status: 400 },
      );
    }

    if (file.size <= 0 || file.size > 10 * 1024 * 1024) {
      return NextResponse.json(
        { error: "File size must be between 1 byte and 10 MB." },
        { status: 400 },
      );
    }

    const safeExt =
      file.name.split(".").pop()?.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8) ||
      "bin";
    const storageKey = `${folder}/${crypto.randomUUID()}.${safeExt}`;
    const bytes = new Uint8Array(await file.arrayBuffer());

    const files = getNeonFilesClient();
    await files.upload(storageKey, bytes, {
      contentType: file.type || "application/octet-stream",
    });

    return NextResponse.json({
      ok: true,
      storageKey,
      url: `/api/objects/${storageKey}`,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to upload object.",
      },
      { status: 500 },
    );
  }
}
