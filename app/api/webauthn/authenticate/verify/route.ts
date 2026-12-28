import { NextResponse, type NextRequest } from "next/server";
import {
  verifyAuthenticationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransport,
} from "@simplewebauthn/server";
import {
  createTwoFactorCookieValue,
  getTwoFactorCookieOptions,
  TWO_FACTOR_COOKIE_NAME,
} from "@/lib/auth/two-factor-cookie";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getWebAuthnConfig } from "@/lib/webauthn/config";

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  }

  let body: { response?: AuthenticationResponseJSON };
  try {
    body = (await request.json()) as { response?: AuthenticationResponseJSON };
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }

  if (!body.response?.id) {
    return NextResponse.json(
      { error: "Falta la respuesta biométrica." },
      { status: 400 },
    );
  }

  const admin = createAdminClient();
  const [{ data: challengeRow }, { data: passkey }] = await Promise.all([
    admin
      .from("webauthn_challenges")
      .select("id, challenge, expires_at")
      .eq("user_id", user.id)
      .eq("type", "authentication")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    admin
      .from("user_passkeys")
      .select("id, public_key, counter, transports")
      .eq("id", body.response.id)
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);

  if (
    !challengeRow ||
    new Date(challengeRow.expires_at).getTime() < Date.now()
  ) {
    return NextResponse.json(
      { error: "El desafío expiró. Reintentá con Face ID." },
      { status: 400 },
    );
  }

  // Consume single-use challenge
  await admin.from("webauthn_challenges").delete().eq("id", challengeRow.id);

  if (!passkey) {
    return NextResponse.json(
      { error: "Credencial no reconocida para esta cuenta." },
      { status: 400 },
    );
  }

  const { rpID, expectedOrigin } = getWebAuthnConfig(request);

  try {
    const verification = await verifyAuthenticationResponse({
      response: body.response,
      expectedChallenge: challengeRow.challenge,
      expectedOrigin,
      expectedRPID: rpID,
      requireUserVerification: true,
      credential: {
        id: passkey.id,
        publicKey: new Uint8Array(Buffer.from(passkey.public_key, "base64url")),
        counter: passkey.counter,
        transports: (passkey.transports ?? undefined) as
          | AuthenticatorTransport[]
          | undefined,
      },
    });

    if (!verification.verified) {
      return NextResponse.json(
        { error: "Verificación con Face ID rechazada." },
        { status: 401 },
      );
    }

    await admin
      .from("user_passkeys")
      .update({
        counter: verification.authenticationInfo.newCounter,
        last_used_at: new Date().toISOString(),
      })
      .eq("id", passkey.id);

    const response = NextResponse.json({ ok: true });
    response.cookies.set(
      TWO_FACTOR_COOKIE_NAME,
      createTwoFactorCookieValue(user.id),
      getTwoFactorCookieOptions(),
    );
    return response;
  } catch {
    return NextResponse.json(
      { error: "No se pudo validar Face ID. Reintentá." },
      { status: 400 },
    );
  }
}
