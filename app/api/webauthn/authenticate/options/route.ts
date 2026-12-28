import { NextResponse, type NextRequest } from "next/server";
import {
  generateAuthenticationOptions,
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

  const admin = createAdminClient();
  const { data: passkeys } = await admin
    .from("user_passkeys")
    .select("id, transports")
    .eq("user_id", user.id);

  if (!passkeys || passkeys.length === 0) {
    return NextResponse.json(
      { error: "No tenés credenciales de Face ID registradas." },
      { status: 400 },
    );
  }

  const { rpID } = getWebAuthnConfig(request);

  const options = await generateAuthenticationOptions({
    rpID,
    userVerification: "required",
    allowCredentials: passkeys.map((pk) => ({
      id: pk.id,
      transports: (pk.transports ?? undefined) as
        | AuthenticatorTransport[]
        | undefined,
    })),
  });

  await admin
    .from("webauthn_challenges")
    .delete()
    .eq("user_id", user.id)
    .eq("type", "authentication");

  const { error: challengeError } = await admin
    .from("webauthn_challenges")
    .insert({
      user_id: user.id,
      challenge: options.challenge,
      type: "authentication",
      expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    });

  if (challengeError) {
    return NextResponse.json(
      { error: "No se pudo iniciar la verificación con Face ID." },
      { status: 500 },
    );
  }

  return NextResponse.json(options);
}
