import { NextResponse, type NextRequest } from "next/server";
import {
  generateRegistrationOptions,
  type AuthenticatorTransport,
} from "@simplewebauthn/server";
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

  const [{ data: profile }, { data: existingPasskeys }] = await Promise.all([
    supabase
      .from("profiles")
      .select("username, display_name")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("user_passkeys")
      .select("id, transports")
      .eq("user_id", user.id),
  ]);

  if (!profile) {
    return NextResponse.json({ error: "Perfil no encontrado." }, { status: 404 });
  }

  const { rpName, rpID } = getWebAuthnConfig(request);

  const options = await generateRegistrationOptions({
    rpName,
    rpID,
    userName: user.email || profile.username,
    userDisplayName: profile.display_name,
    attestationType: "none",
    excludeCredentials: (existingPasskeys ?? []).map((pk) => ({
      id: pk.id,
      transports: (pk.transports ?? undefined) as
        | AuthenticatorTransport[]
        | undefined,
    })),
    authenticatorSelection: {
      authenticatorAttachment: "platform",
      userVerification: "required",
      residentKey: "preferred",
    },
  });

  const admin = createAdminClient();
  // Clean old registration challenges for this user
  await admin
    .from("webauthn_challenges")
    .delete()
    .eq("user_id", user.id)
    .eq("type", "registration");

  const { error: challengeError } = await admin
    .from("webauthn_challenges")
    .insert({
      user_id: user.id,
      challenge: options.challenge,
      type: "registration",
      expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    });

  if (challengeError) {
    return NextResponse.json(
      { error: "No se pudo iniciar el registro de Face ID." },
      { status: 500 },
    );
  }

  return NextResponse.json(options);
}
