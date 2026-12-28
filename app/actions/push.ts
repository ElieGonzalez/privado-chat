"use server";

import { z } from "zod";
import { requireAuth } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const pushSubscriptionSchema = z.object({
  endpoint: z
    .string()
    .url("Endpoint de notificación inválido.")
    .startsWith("https://", "El endpoint debe usar HTTPS."),
  p256dh: z.string().min(16, "Clave p256dh inválida."),
  auth: z.string().min(8, "Clave auth inválida."),
});

export interface PushActionResult {
  ok: boolean;
  error?: string;
}

export async function savePushSubscriptionAction(input: {
  endpoint: string;
  p256dh: string;
  auth: string;
}): Promise<PushActionResult> {
  const { userId } = await requireAuth();

  const parsed = pushSubscriptionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ?? "Suscripción push inválida.",
    };
  }

  // Use admin upsert after verifying userId so switching accounts on the same
  // device cleanly reassigns the unique browser endpoint to the active user.
  const admin = createAdminClient();
  const { error } = await admin.from("push_subscriptions").upsert(
    {
      user_id: userId,
      endpoint: parsed.data.endpoint,
      p256dh: parsed.data.p256dh,
      auth: parsed.data.auth,
    },
    { onConflict: "endpoint" },
  );

  if (error) {
    return {
      ok: false,
      error: "No se pudo guardar la suscripción de notificaciones.",
    };
  }

  return { ok: true };
}

export async function removePushSubscriptionAction(
  endpoint: string,
): Promise<PushActionResult> {
  const { userId } = await requireAuth();
  if (!endpoint) {
    return { ok: false, error: "Endpoint inválido." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("push_subscriptions")
    .delete()
    .eq("user_id", userId)
    .eq("endpoint", endpoint);

  if (error) {
    return {
      ok: false,
      error: "No se pudo desactivar la suscripción.",
    };
  }

  return { ok: true };
}
