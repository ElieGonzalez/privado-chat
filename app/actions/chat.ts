"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth/session";
import { sendPushForMessage } from "@/lib/push/send";
import { createClient } from "@/lib/supabase/server";
import type { ChatMessage } from "@/lib/chat/types";

const createConversationSchema = z.object({
  isGroup: z.boolean(),
  name: z.string().trim().max(60, "El nombre del grupo es muy largo.").optional(),
  memberIds: z
    .array(z.string().uuid("Usuario inválido."))
    .min(1, "Seleccioná al menos un contacto."),
});

export interface CreateConversationResult {
  ok: boolean;
  conversationId?: string;
  error?: string;
}

export async function createConversationAction(input: {
  isGroup: boolean;
  name?: string;
  memberIds: string[];
}): Promise<CreateConversationResult> {
  const { userId } = await requireAuth();

  const parsed = createConversationSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Datos inválidos.",
    };
  }

  const uniqueOtherIds = Array.from(
    new Set(parsed.data.memberIds.filter((id) => id !== userId)),
  );

  if (uniqueOtherIds.length === 0) {
    return {
      ok: false,
      error: "Seleccioná al menos otra persona para iniciar el chat.",
    };
  }

  const isGroup = parsed.data.isGroup || uniqueOtherIds.length > 1;
  const trimmedName = parsed.data.name?.trim() ?? "";

  if (isGroup && trimmedName.length < 2) {
    return {
      ok: false,
      error: "Ingresá un nombre para el grupo (mínimo 2 caracteres).",
    };
  }

  const supabase = await createClient();

  // Reuse existing 1-to-1 conversation if one already exists between these two users
  if (!isGroup && uniqueOtherIds.length === 1) {
    const otherUserId = uniqueOtherIds[0];

    const { data: myDirectMemberships } = await supabase
      .from("conversation_members")
      .select("conversation_id, conversation:conversations!inner(id, is_group)")
      .eq("user_id", userId)
      .eq("conversation.is_group", false);

    const directIds = (myDirectMemberships ?? []).map((m) => m.conversation_id);

    if (directIds.length > 0) {
      const { data: existingMatch } = await supabase
        .from("conversation_members")
        .select("conversation_id")
        .in("conversation_id", directIds)
        .eq("user_id", otherUserId)
        .limit(1)
        .maybeSingle();

      if (existingMatch) {
        return { ok: true, conversationId: existingMatch.conversation_id };
      }
    }
  }

  // Create new conversation
  const { data: conversation, error: convError } = await supabase
    .from("conversations")
    .insert({
      is_group: isGroup,
      name: isGroup ? trimmedName : null,
      created_by: userId,
    })
    .select("id")
    .single();

  if (convError || !conversation) {
    return {
      ok: false,
      error: "No se pudo crear la conversación. Reintentá.",
    };
  }

  const membersToInsert = [userId, ...uniqueOtherIds].map((memberId) => ({
    conversation_id: conversation.id,
    user_id: memberId,
  }));

  const { error: membersError } = await supabase
    .from("conversation_members")
    .insert(membersToInsert);

  if (membersError) {
    await supabase.from("conversations").delete().eq("id", conversation.id);
    return {
      ok: false,
      error: "No se pudieron agregar los participantes al chat.",
    };
  }

  revalidatePath("/chat");
  return { ok: true, conversationId: conversation.id };
}

const sendMessageSchema = z.object({
  conversationId: z.string().uuid("Conversación inválida."),
  content: z
    .string()
    .trim()
    .min(1, "Escribí un mensaje.")
    .max(8000, "El mensaje supera el límite permitido."),
});

export interface SendMessageResult {
  ok: boolean;
  message?: ChatMessage;
  error?: string;
}

export async function sendMessageAction(input: {
  conversationId: string;
  content: string;
}): Promise<SendMessageResult> {
  const { userId, profile } = await requireAuth();

  const parsed = sendMessageSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Mensaje inválido.",
    };
  }

  const supabase = await createClient();
  const { data: message, error } = await supabase
    .from("messages")
    .insert({
      conversation_id: parsed.data.conversationId,
      sender_id: userId,
      content: parsed.data.content,
    })
    .select("id, conversation_id, sender_id, content, created_at")
    .single();

  if (error || !message) {
    return {
      ok: false,
      error: "No se pudo enviar el mensaje. Verificá tu conexión.",
    };
  }

  revalidatePath("/chat");
  revalidatePath(`/chat/${parsed.data.conversationId}`);

  // Dispatch Web Push notifications after returning the response so sending stays instant
  after(async () => {
    try {
      await sendPushForMessage({
        conversationId: parsed.data.conversationId,
        senderId: userId,
        senderDisplayName: profile.display_name,
        content: parsed.data.content,
      });
    } catch {
      // Never impact message persistence if push transport fails
    }
  });

  return { ok: true, message };
}
