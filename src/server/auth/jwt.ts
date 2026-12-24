import { SignJWT, jwtVerify, type JWTPayload } from "jose";
import { env } from "@/env";

export const AUTH_COOKIE_NAME = "rami_session";
export const AUTH_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface AuthTokenPayload {
  sub: string;
  roleId: string;
  tv: number;
}

function getSecretKey(): Uint8Array {
  return new TextEncoder().encode(env.AUTH_JWT_SECRET);
}

function parseAuthPayload(payload: JWTPayload): AuthTokenPayload | null {
  if (
    typeof payload.sub !== "string" ||
    payload.sub.length === 0 ||
    typeof payload.roleId !== "string" ||
    payload.roleId.length === 0 ||
    typeof payload.tv !== "number"
  ) {
    return null;
  }

  return {
    sub: payload.sub,
    roleId: payload.roleId,
    tv: payload.tv,
  };
}

export async function signAuthToken(
  payload: AuthTokenPayload,
  expiresInSeconds = AUTH_TOKEN_TTL_SECONDS,
): Promise<string> {
  return new SignJWT({
    roleId: payload.roleId,
    tv: payload.tv,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime(`${expiresInSeconds}s`)
    .sign(getSecretKey());
}

export async function verifyAuthToken(
  token: string,
): Promise<AuthTokenPayload | null> {
  if (!token) {
    return null;
  }

  try {
    const { payload } = await jwtVerify(token, getSecretKey(), {
      algorithms: ["HS256"],
    });
    return parseAuthPayload(payload);
  } catch {
    return null;
  }
}
