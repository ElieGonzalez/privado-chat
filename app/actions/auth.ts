"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { TWO_FACTOR_COOKIE_NAME } from "@/lib/auth/two-factor-cookie";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  getSafeNextPath,
  inviteCodeSchema,
  loginSchema,
  registerWithInviteSchema,
} from "@/lib/auth/schemas";

export interface AuthActionState {
  error: string | null;
  fieldErrors?: Partial<
    Record<"code" | "displayName" | "username" | "email" | "password", string>
  >;
}

export async function loginAction(
  _prevState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = loginSchema.safeParse({
    email: String(formData.get("email") ?? ""),
    password: String(formData.get("password") ?? ""),
    next: String(formData.get("next") ?? ""),
  });

  if (!parsed.success) {
    const fieldErrors: AuthActionState["fieldErrors"] = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if (key === "email" || key === "password") {
        fieldErrors[key] ??= issue.message;
      }
    }
    return {
      error: "Revisá los datos ingresados.",
      fieldErrors,
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error || !data.user) {
    return {
      error: "Correo o contraseña incorrectos.",
    };
  }

  const cookieStore = await cookies();
  cookieStore.delete(TWO_FACTOR_COOKIE_NAME);

  if (data.user.app_metadata?.faceid_2fa === true) {
    redirect("/verify-2fa");
  }

  redirect(getSafeNextPath(parsed.data.next));
}

export async function logoutAction(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(TWO_FACTOR_COOKIE_NAME);
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export interface ValidateInviteResult {
  ok: boolean;
  code?: string;
  error?: string;
}

export async function validateInviteCodeAction(
  rawCode: string,
): Promise<ValidateInviteResult> {
  const parsed = inviteCodeSchema.safeParse(rawCode);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Código de invitación inválido.",
    };
  }

  const code = parsed.data;
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("invite_codes")
    .select("code, is_used")
    .eq("code", code)
    .maybeSingle();

  if (error) {
    return {
      ok: false,
      error: "No se pudo verificar el código en este momento. Reintentá.",
    };
  }

  if (!data || data.is_used) {
    return {
      ok: false,
      error: "El código de invitación no existe o ya fue utilizado.",
    };
  }

  return { ok: true, code: data.code };
}

async function releaseReservedCode(code: string, userId?: string) {
  const admin = createAdminClient();
  if (userId) {
    await admin
      .from("invite_codes")
      .update({ is_used: false, used_by: null, used_at: null })
      .eq("code", code)
      .or(`used_by.is.null,used_by.eq.${userId}`);
    return;
  }

  await admin
    .from("invite_codes")
    .update({ is_used: false, used_by: null, used_at: null })
    .eq("code", code)
    .is("used_by", null);
}

export async function registerWithInvite(
  _prevState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = registerWithInviteSchema.safeParse({
    code: String(formData.get("code") ?? ""),
    displayName: String(formData.get("displayName") ?? ""),
    username: String(formData.get("username") ?? ""),
    email: String(formData.get("email") ?? ""),
    password: String(formData.get("password") ?? ""),
  });

  if (!parsed.success) {
    const fieldErrors: AuthActionState["fieldErrors"] = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if (
        key === "code" ||
        key === "displayName" ||
        key === "username" ||
        key === "email" ||
        key === "password"
      ) {
        fieldErrors[key] ??= issue.message;
      }
    }
    return {
      error: "Revisá los campos marcados antes de continuar.",
      fieldErrors,
    };
  }

  const { code, displayName, username, email, password } = parsed.data;
  const admin = createAdminClient();

  // Check username availability first so we avoid unnecessary reservation churn
  const { data: existingUsername, error: usernameCheckError } = await admin
    .from("profiles")
    .select("id")
    .ilike("username", username)
    .maybeSingle();

  if (usernameCheckError) {
    return {
      error: "No se pudo validar la disponibilidad del usuario. Reintentá.",
    };
  }

  if (existingUsername) {
    return {
      error: "Ese nombre de usuario ya está en uso.",
      fieldErrors: { username: "Elegí otro nombre de usuario." },
    };
  }

  // Step 1: Atomically reserve the invite code (row-locked UPDATE ... WHERE is_used = false)
  const reservedAt = new Date().toISOString();
  const { data: reservedInvite, error: reserveError } = await admin
    .from("invite_codes")
    .update({
      is_used: true,
      used_at: reservedAt,
    })
    .eq("code", code)
    .eq("is_used", false)
    .select("code")
    .maybeSingle();

  if (reserveError) {
    return {
      error: "Error al validar el código de invitación. Reintentá.",
    };
  }

  if (!reservedInvite) {
    return {
      error: "El código de invitación no existe o ya fue utilizado.",
      fieldErrors: { code: "Código inválido o ya consumido." },
    };
  }

  // Step 2: Create Auth user server-side with Service Role (email confirmed)
  const { data: authData, error: createUserError } =
    await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });

  if (createUserError || !authData.user) {
    await releaseReservedCode(code);

    const lowerMsg = (createUserError?.message ?? "").toLowerCase();
    if (lowerMsg.includes("already") || lowerMsg.includes("registered")) {
      return {
        error: "Ya existe una cuenta registrada con ese correo electrónico.",
        fieldErrors: { email: "Este correo ya está registrado." },
      };
    }

    return {
      error: "No se pudo crear la cuenta. Verificá los datos e intentá de nuevo.",
    };
  }

  const newUserId = authData.user.id;

  // Step 3: Insert profile with role = 'user'
  const { error: profileError } = await admin.from("profiles").insert({
    id: newUserId,
    username,
    display_name: displayName,
    role: "user",
  });

  if (profileError) {
    // Step 5: Rollback auth user and invite code reservation
    await admin.auth.admin.deleteUser(newUserId);
    await releaseReservedCode(code, newUserId);

    if (profileError.code === "23505") {
      return {
        error: "Ese nombre de usuario ya fue tomado por otra persona.",
        fieldErrors: { username: "Elegí otro nombre de usuario." },
      };
    }

    return {
      error: "No se pudo completar tu perfil. Reintentá en unos segundos.",
    };
  }

  // Step 4: Link consumed invite code to the newly created profile
  const { error: finalizeInviteError } = await admin
    .from("invite_codes")
    .update({
      is_used: true,
      used_by: newUserId,
      used_at: reservedAt,
    })
    .eq("code", code)
    .is("used_by", null);

  if (finalizeInviteError) {
    // Step 5: Release invite code first (avoids FK block), then delete auth user (cascades profile)
    await releaseReservedCode(code, newUserId);
    await admin.auth.admin.deleteUser(newUserId);

    return {
      error: "No se pudo finalizar el registro con tu código. Reintentá.",
    };
  }

  // Sign the newly created user in so session cookies are immediately active
  const supabase = await createClient();
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (signInError) {
    redirect("/login?registered=1");
  }

  redirect("/chat");
}
