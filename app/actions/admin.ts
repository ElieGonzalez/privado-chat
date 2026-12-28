"use server";

import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

// Unambiguous uppercase letters + digits (no O/0, I/1) for easy mobile typing
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const DIGITS = "23456789";

function generateReadableInviteCode(): string {
  let partA = "";
  let partB = "";
  for (let i = 0; i < 4; i += 1) {
    partA += LETTERS[randomInt(0, LETTERS.length)];
    partB += DIGITS[randomInt(0, DIGITS.length)];
  }
  return `${partA}-${partB}`;
}

export interface CreateInviteResult {
  ok: boolean;
  code?: string;
  error?: string;
}

export async function createInviteCodeAction(): Promise<CreateInviteResult> {
  const { userId } = await requireOwner();
  const supabase = await createClient();

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = generateReadableInviteCode();
    const { error } = await supabase.from("invite_codes").insert({
      code,
      created_by: userId,
      is_used: false,
    });

    if (!error) {
      revalidatePath("/admin");
      return { ok: true, code };
    }

    // Retry only on primary key collision
    if (error.code !== "23505") {
      return {
        ok: false,
        error: "No se pudo generar el código de invitación.",
      };
    }
  }

  return {
    ok: false,
    error: "No se pudo generar un código único. Reintentá.",
  };
}

export interface RevokeInviteResult {
  ok: boolean;
  error?: string;
}

export async function revokeInviteCodeAction(
  code: string,
): Promise<RevokeInviteResult> {
  await requireOwner();
  const supabase = await createClient();

  const { error } = await supabase
    .from("invite_codes")
    .delete()
    .eq("code", code)
    .eq("is_used", false);

  if (error) {
    return {
      ok: false,
      error: "No se pudo eliminar el código.",
    };
  }

  revalidatePath("/admin");
  return { ok: true };
}
