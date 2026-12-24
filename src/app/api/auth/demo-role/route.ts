import { asc } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { env } from "@/env";
import { DEMO_ROLE_COOKIE, getAuthContext } from "@/server/auth/context";
import { db } from "@/server/db";
import { roles } from "@/server/db/schema";

export async function GET(req: Request) {
  if (env.NODE_ENV !== "development" || env.DEMO_OPEN_ACCESS !== "true") {
    return NextResponse.json({ enabled: false, roles: [] });
  }

  const user = await getAuthContext(req);
  const allRoles = await db
    .select({
      id: roles.id,
      name: roles.name,
      description: roles.description,
      isSystem: roles.isSystem,
    })
    .from(roles)
    .orderBy(asc(roles.name));

  return NextResponse.json({
    enabled: true,
    activeRoleId: user?.roleId ?? null,
    roles: allRoles,
  });
}

const switchSchema = z.object({
  roleId: z.string().uuid().nullable(),
});

export async function POST(req: Request) {
  if (env.NODE_ENV !== "development" || env.DEMO_OPEN_ACCESS !== "true") {
    return NextResponse.json(
      { error: "Role switcher is only available in demo mode." },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = switchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid roleId" }, { status: 400 });
  }

  const res = NextResponse.json({ ok: true, roleId: parsed.data.roleId });
  if (parsed.data.roleId) {
    res.cookies.set(DEMO_ROLE_COOKIE, parsed.data.roleId, {
      path: "/",
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 7,
    });
  } else {
    res.cookies.delete(DEMO_ROLE_COOKIE);
  }
  return res;
}
