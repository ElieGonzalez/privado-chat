import "server-only";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type {
  ChatMember,
  ChatMessage,
  ConversationDetail,
  ConversationListItem,
} from "./types";

const uuidSchema = z.string().uuid();

function extractProfile(
  raw: ChatMember | ChatMember[] | null,
): ChatMember | null {
  if (!raw) return null;
  return Array.isArray(raw) ? (raw[0] ?? null) : raw;
}

function resolveConversationMeta(
  conversation: { is_group: boolean; name: string | null },
  members: ChatMember[],
  currentUserId: string,
): { title: string; subtitle: string } {
  const others = members.filter((m) => m.id !== currentUserId);

  if (conversation.is_group) {
    const title =
      conversation.name?.trim() ||
      others.map((m) => m.display_name).join(", ") ||
      "Grupo privado";
    const subtitle = `${members.length} ${members.length === 1 ? "miembro" : "miembros"}`;
    return { title, subtitle };
  }

  const peer = others[0] ?? members[0];
  if (!peer) {
    return { title: "Chat privado", subtitle: "" };
  }

  return {
    title: peer.display_name,
    subtitle: `@${peer.username}`,
  };
}

export async function listAvailableContacts(
  currentUserId: string,
): Promise<ChatMember[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("id, username, display_name, avatar_url, e2ee_public_key")
    .neq("id", currentUserId)
    .order("display_name", { ascending: true });

  return data ?? [];
}

export async function listUserConversations(
  currentUserId: string,
): Promise<ConversationListItem[]> {
  const supabase = await createClient();

  const { data } = await supabase.rpc("get_user_conversations");

  return (data ?? []).map((row) => {
    const members = Array.isArray(row.members)
      ? (row.members as unknown as ChatMember[])
      : [];
    const lastMessage =
      row.last_message && typeof row.last_message === "object"
        ? (row.last_message as unknown as ChatMessage)
        : null;
    const { title, subtitle } = resolveConversationMeta(
      row,
      members,
      currentUserId,
    );

    return {
      id: row.id,
      is_group: row.is_group,
      name: row.name,
      title,
      subtitle,
      created_at: row.created_at,
      members,
      last_message: lastMessage,
    };
  });
}

export async function getConversationDetail(
  conversationId: string,
  currentUserId: string,
): Promise<ConversationDetail | null> {
  if (!uuidSchema.safeParse(conversationId).success) {
    return null;
  }

  const supabase = await createClient();

  const [
    { data: conversation },
    { data: membersData },
    { data: messagesData },
    { data: myKey },
  ] = await Promise.all([
    supabase
      .from("conversations")
      .select("id, is_group, name, created_at")
      .eq("id", conversationId)
      .maybeSingle(),
    supabase
      .from("conversation_members")
      .select(
        "profile:profiles!conversation_members_user_id_fkey(id, username, display_name, avatar_url, e2ee_public_key)",
      )
      .eq("conversation_id", conversationId),
    supabase
      .from("messages")
      .select("id, conversation_id, sender_id, content, created_at")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("conversation_keys")
      .select(
        "conversation_id, user_id, encrypted_key, sender_public_key, iv, key_version",
      )
      .eq("conversation_id", conversationId)
      .eq("user_id", currentUserId)
      .maybeSingle(),
  ]);

  if (!conversation) {
    return null;
  }

  const members: ChatMember[] = [];
  for (const row of membersData ?? []) {
    const profile = extractProfile(row.profile);
    if (profile) {
      members.push(profile);
    }
  }

  if (!members.some((m) => m.id === currentUserId)) {
    return null;
  }

  const { title, subtitle } = resolveConversationMeta(
    conversation,
    members,
    currentUserId,
  );

  const messages = [...(messagesData ?? [])].reverse();

  return {
    id: conversation.id,
    is_group: conversation.is_group,
    name: conversation.name,
    title,
    subtitle,
    created_at: conversation.created_at,
    members,
    messages,
    myConversationKey: myKey ?? null,
  };
}
