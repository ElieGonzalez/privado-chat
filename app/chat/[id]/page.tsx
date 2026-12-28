import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireAuth } from "@/lib/auth/session";
import { getConversationDetail } from "@/lib/chat/queries";
import { ChatRoom } from "@/components/chat/chat-room";

export const metadata: Metadata = {
  title: "Conversación",
};

export const dynamic = "force-dynamic";

export default async function ChatConversationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { userId } = await requireAuth();
  const { id } = await params;

  const conversation = await getConversationDetail(id, userId);
  if (!conversation) {
    notFound();
  }

  return <ChatRoom conversation={conversation} currentUserId={userId} />;
}
