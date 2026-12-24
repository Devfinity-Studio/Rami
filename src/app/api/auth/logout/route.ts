import { NextResponse } from "next/server";
import { env } from "@/env";
import { AUTH_COOKIE_NAME } from "@/server/auth/jwt";

export async function POST() {
  const response = NextResponse.json({ ok: true });

  response.cookies.set({
    name: AUTH_COOKIE_NAME,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });

  return response;
}
