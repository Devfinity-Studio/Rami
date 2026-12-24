import { NextResponse } from "next/server";
import { z } from "zod";
import {
  liveBillSyncItemSchema,
  syncLiveBillsBatch,
} from "@/server/api/routers/bills";
import { getAuthContext } from "@/server/auth/context";
import { RbacError, requirePermission } from "@/server/auth/rbac";

const syncPayloadSchema = z.object({
  bills: z.array(liveBillSyncItemSchema).min(1).max(200),
});

export async function POST(req: Request) {
  try {
    const user = await getAuthContext(req);
    await requirePermission(user, "crm", "create");

    const rawBody = await req.json().catch(() => null);
    const parsed = syncPayloadSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid live bills payload.", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const synced = await syncLiveBillsBatch({
      items: parsed.data.bills,
      actorId: user?.id ?? null,
    });

    return NextResponse.json({
      ok: true,
      syncedCount: synced.length,
    });
  } catch (error) {
    if (error instanceof RbacError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json(
      { error: "Failed to sync live bills." },
      { status: 500 },
    );
  }
}
