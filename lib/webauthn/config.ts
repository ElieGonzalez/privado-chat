import "server-only";

import type { NextRequest } from "next/server";

export function getWebAuthnConfig(request: NextRequest) {
  const forwardedHost = request.headers.get("x-forwarded-host");
  const hostHeader = forwardedHost || request.headers.get("host") || "localhost:3000";
  const host = hostHeader.split(",")[0].trim();
  const rpID = host.split(":")[0];

  const forwardedProto = request.headers.get("x-forwarded-proto");
  const proto =
    forwardedProto?.split(",")[0].trim() ||
    (rpID === "localhost" || rpID === "127.0.0.1" ? "http" : "https");

  const origin = `${proto}://${host}`;

  return {
    rpName: "Privado",
    rpID,
    expectedOrigin: origin,
  };
}

export function inferDeviceName(userAgent: string | null): string {
  const ua = userAgent ?? "";
  if (/iPhone/i.test(ua)) return "iPhone · Face ID";
  if (/iPad/i.test(ua)) return "iPad · Biometría";
  if (/Macintosh/i.test(ua)) return "Mac · Touch ID";
  if (/Android/i.test(ua)) return "Android · Biometría";
  if (/Windows/i.test(ua)) return "Windows Hello";
  return "Dispositivo confiable";
}
