import { NextResponse, type NextRequest } from "next/server";
import {
  verifyRegistrationResponse,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import {
  createTwoFactorCookieValue,
  getTwoFactorCookieOptions,
  TWO_FACTOR_COOKIE_NAME,
} from "@/lib/auth/two-factor-cookie";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getWebAuthnConfig, inferDeviceName } from "@/lib/webauthn/config";

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  }

  let body: { response?: RegistrationResponseJSON; deviceName?: string };
  try {
    body = (await request.json()) as {
      response?: RegistrationResponseJSON;
      deviceName?: string;
    };
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }

  if (!body.response) {
    return NextResponse.json(
      { error: "Falta la respuesta biométrica." },
      { status: 400 },
    );
  }

  const admin = createAdminClient();
  const { data: challengeRow } = await admin
    .from("webauthn_challenges")
    .select("id, challenge, expires_at")
    .eq("user_id", user.id)
    .eq("type", "registration")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (
    !challengeRow ||
    new Date(challengeRow.expires_at).getTime() < Date.now()
  ) {
    return NextResponse.json(
      { error: "El desafío expiró. Reintentá activar Face ID." },
      { status: 400 },
    );
  }

  // Consume challenge immediately (single-use)
  await admin.from("webauthn_challenges").delete().eq("id", challengeRow.id);

  const { rpID, expectedOrigin } = getWebAuthnConfig(request);

  try {
    const verification = await verifyRegistrationResponse({
      response: body.response,
      expectedChallenge: challengeRow.challenge,
      expectedOrigin,
      expectedRPID: rpID,
      requireUserVerification: true,
    });

    if (!verification.verified || !verification.registrationInfo) {
      return NextResponse.json(
        { error: "No se pudo verificar Face ID." },
        { status: 400 },
      );
    }

    const { credential, credentialBackedUp } = verification.registrationInfo;
    const publicKeyBase64Url = Buffer.from(credential.publicKey).toString(
      "base64url",
    );
    const deviceName =
      body.deviceName?.trim().slice(0, 50) ||
      inferDeviceName(request.headers.get("user-agent"));

    const { error: insertError } = await admin.from("user_passkeys").insert({
      id: credential.id,
      user_id: user.id,
      public_key: publicKeyBase64Url,
      counter: credential.counter,
      device_name: deviceName,
      transports: credential.transports ?? null,
      backed_up: credentialBackedUp,
    });

    if (insertError) {
      return NextResponse.json(
        { error: "No se pudo guardar la credencial de Face ID." },
        { status: 500 },
      );
    }

    // Enable 2FA flag in both profiles and immutable server app_metadata
    await Promise.all([
      admin
        .from("profiles")
        .update({ mfa_faceid_enabled: true })
        .eq("id", user.id),
      admin.auth.admin.updateUserById(user.id, {
        app_metadata: {
          ...(user.app_metadata ?? {}),
          faceid_2fa: true,
        },
      }),
    ]);

    const response = NextResponse.json({ ok: true, deviceName });
    response.cookies.set(
      TWO_FACTOR_COOKIE_NAME,
      createTwoFactorCookieValue(user.id),
      getTwoFactorCookieOptions(),
    );
    return response;
  } catch {
    return NextResponse.json(
      { error: "Error verificando la credencial biométrica." },
      { status: 400 },
    );
  }
}
