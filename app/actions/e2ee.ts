"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAuth } from "@/lib/auth/session";
import type { ConversationKeyRecord } from "@/lib/chat/types";
import type { Json } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";

const publicKeySchema = z.string().min(40).max(2048);

export async function saveE2eePublicKeyAction(
  publicKeyJson: string,
): Promise<{ ok: boolean; error?: string }> {
  const { userId } = await requireAuth();
  const parsed = publicKeySchema.safeParse(publicKeyJson);
  if (!parsed.success) {
    return { ok: false, error: "Clave pública inválida." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ e2ee_public_key: parsed.data })
    .eq("id", userId);

  if (error) {
    return { ok: false, error: "No se pudo guardar la clave pública." };
  }

  return { ok: true };
}

const backupSchema = z.object({
  version: z.literal(1),
  salt: z.string().min(10),
  iv: z.string().min(10),
  ciphertext: z.string().min(20),
});

export async function saveE2eeBackupAction(
  backup: {
    version: 1;
    salt: string;
    iv: string;
    ciphertext: string;
  },
  publicKeyJson?: string,
): Promise<{ ok: boolean; error?: string }> {
  const { userId } = await requireAuth();
  const parsed = backupSchema.safeParse(backup);
  if (!parsed.success) {
    return { ok: false, error: "Respaldo cifrado inválido." };
  }

  const supabase = await createClient();
  const updatePayload: {
    e2ee_encrypted_backup: Json;
    e2ee_public_key?: string;
  } = {
    e2ee_encrypted_backup: parsed.data as unknown as Json,
  };

  if (publicKeyJson && publicKeySchema.safeParse(publicKeyJson).success) {
    updatePayload.e2ee_public_key = publicKeyJson;
  }

  const { error } = await supabase
    .from("profiles")
    .update(updatePayload)
    .eq("id", userId);

  if (error) {
    return { ok: false, error: "No se pudo guardar el respaldo cifrado." };
  }

  revalidatePath("/settings");
  return { ok: true };
}

const conversationKeysBatchSchema = z.object({
  conversationId: z.string().uuid(),
  keys: z
    .array(
      z.object({
        user_id: z.string().uuid(),
        encrypted_key: z.string().min(16),
        sender_public_key: z.string().min(40),
        iv: z.string().min(8),
      }),
    )
    .min(1),
});

export async function saveConversationKeysAction(input: {
  conversationId: string;
  keys: Array<{
    user_id: string;
    encrypted_key: string;
    sender_public_key: string;
    iv: string;
  }>;
}): Promise<{ ok: boolean; myKey: ConversationKeyRecord | null }> {
  const { userId } = await requireAuth();
  const parsed = conversationKeysBatchSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, myKey: null };
  }

  const supabase = await createClient();

  const rows = parsed.data.keys.map((k) => ({
    conversation_id: parsed.data.conversationId,
    user_id: k.user_id,
    encrypted_key: k.encrypted_key,
    sender_public_key: k.sender_public_key,
    iv: k.iv,
    key_version: 1,
  }));

  await supabase.from("conversation_keys").upsert(rows, {
    onConflict: "conversation_id,user_id",
    ignoreDuplicates: true,
  });

  const { data: myKey } = await supabase
    .from("conversation_keys")
    .select(
      "conversation_id, user_id, encrypted_key, sender_public_key, iv, key_version",
    )
    .eq("conversation_id", parsed.data.conversationId)
    .eq("user_id", userId)
    .maybeSingle();

  return { ok: Boolean(myKey), myKey: myKey ?? null };
}
