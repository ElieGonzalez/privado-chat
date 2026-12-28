import type { Metadata } from "next";
import { requireAuth } from "@/lib/auth/session";
import {
  listAvailableContacts,
  listUserConversations,
} from "@/lib/chat/queries";
import { ChatListClient } from "@/components/chat/chat-list-client";

export const metadata: Metadata = {
  title: "Chats",
};

export const dynamic = "force-dynamic";

export default async function ChatIndexPage() {
  const { userId, profile } = await requireAuth();

  const [conversations, contacts] = await Promise.all([
    listUserConversations(userId),
    listAvailableContacts(userId),
  ]);

  return (
    <ChatListClient
      currentUser={{
        id: userId,
        displayName: profile.display_name,
        username: profile.username,
        isOwner: profile.role === "owner",
        hasE2eePublicKey: Boolean(profile.e2ee_public_key),
      }}
      initialConversations={conversations}
      contacts={contacts}
    />
  );
}
