"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAuth } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Ingresá tu contraseña actual."),
  newPassword: z
    .string()
    .min(8, "La nueva contraseña debe tener al menos 8 caracteres.")
    .max(128, "La contraseña es demasiado larga."),
});

export interface ChangePasswordState {
  ok?: boolean;
  error: string | null;
}

export async function changePasswordAction(
  _prevState: ChangePasswordState,
  formData: FormData,
): Promise<ChangePasswordState> {
  const { email } = await requireAuth();

  if (!email) {
    return { error: "No se encontró el correo de tu cuenta." };
  }

  const parsed = changePasswordSchema.safeParse({
    currentPassword: String(formData.get("currentPassword") ?? ""),
    newPassword: String(formData.get("newPassword") ?? ""),
  });

  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Datos inválidos.",
    };
  }

  if (parsed.data.currentPassword === parsed.data.newPassword) {
    return {
      error: "La nueva contraseña debe ser distinta a la actual.",
    };
  }

  const supabase = await createClient();

  // Verify current password first
  const { error: verifyError } = await supabase.auth.signInWithPassword({
    email,
    password: parsed.data.currentPassword,
  });

  if (verifyError) {
    return { error: "La contraseña actual es incorrecta." };
  }

  const { error: updateError } = await supabase.auth.updateUser({
    password: parsed.data.newPassword,
  });

  if (updateError) {
    return {
      error: "No se pudo actualizar la contraseña. Reintentá.",
    };
  }

  return { ok: true, error: null };
}

export async function removePasskeyAction(
  passkeyId: string,
): Promise<{ ok: boolean; error?: string }> {
  const { userId } = await requireAuth();
  const admin = createAdminClient();

  const { error } = await admin
    .from("user_passkeys")
    .delete()
    .eq("id", passkeyId)
    .eq("user_id", userId);

  if (error) {
    return { ok: false, error: "No se pudo eliminar la credencial." };
  }

  const { count } = await admin
    .from("user_passkeys")
    .select("id", { head: true, count: "exact" })
    .eq("user_id", userId);

  if ((count ?? 0) === 0) {
    const { data: userData } = await admin.auth.admin.getUserById(userId);
    await Promise.all([
      admin
        .from("profiles")
        .update({ mfa_faceid_enabled: false })
        .eq("id", userId),
      admin.auth.admin.updateUserById(userId, {
        app_metadata: {
          ...(userData.user?.app_metadata ?? {}),
          faceid_2fa: false,
        },
      }),
    ]);
  }

  revalidatePath("/settings");
  return { ok: true };
}
