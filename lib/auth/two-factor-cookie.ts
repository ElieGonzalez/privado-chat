import { createHmac, timingSafeEqual } from "node:crypto";

export const TWO_FACTOR_COOKIE_NAME = "privado_2fa";
export const TWO_FACTOR_COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

function getSigningSecret(): string {
  const base = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base) {
    throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY for 2FA cookie signing.");
  }
  return createHmac("sha256", "privado-2fa-cookie-key-v1")
    .update(base)
    .digest("hex");
}

function signPayload(payload: string): string {
  return createHmac("sha256", getSigningSecret())
    .update(payload)
    .digest("base64url");
}

export function createTwoFactorCookieValue(userId: string): string {
  const expiresAt = Math.floor(Date.now() / 1000) + TWO_FACTOR_COOKIE_MAX_AGE;
  const payload = `${userId}.${expiresAt}`;
  const sig = signPayload(payload);
  return `${payload}.${sig}`;
}

export function verifyTwoFactorCookieValue(
  cookieValue: string | undefined,
  expectedUserId: string,
): boolean {
  if (!cookieValue) return false;
  const parts = cookieValue.split(".");
  if (parts.length !== 3) return false;

  const [userId, expiresStr, providedSig] = parts;
  if (userId !== expectedUserId) return false;

  const expiresAt = Number(expiresStr);
  if (!Number.isFinite(expiresAt) || expiresAt <= Math.floor(Date.now() / 1000)) {
    return false;
  }

  const expectedSig = signPayload(`${userId}.${expiresStr}`);
  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length) return false;

  return timingSafeEqual(a, b);
}

export function getTwoFactorCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: TWO_FACTOR_COOKIE_MAX_AGE,
  };
}
