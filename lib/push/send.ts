import "server-only";

import * as webpush from "web-push";
import { createAdminClient } from "@/lib/supabase/admin";

let vapidConfigured = false;

function ensureVapidConfigured(): boolean {
  if (vapidConfigured) return true;

  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || "mailto:admin@privado.local";

  if (!publicKey || !privateKey) {
    return false;
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);
  vapidConfigured = true;
  return true;
}

function truncatePreview(text: string, maxLength = 140): string {
  const singleLine = text.replace(/\s+/g, " ").trim();
  if (singleLine.length <= maxLength) return singleLine;
  return `${singleLine.slice(0, maxLength - 1)}…`;
}

export interface SendMessagePushInput {
  conversationId: string;
  senderId: string;
  senderDisplayName: string;
  content: string;
}

export async function sendPushForMessage({
  conversationId,
  senderId,
  senderDisplayName,
  content,
}: SendMessagePushInput): Promise<{ sent: number; failed: number }> {
  if (!ensureVapidConfigured()) {
    return { sent: 0, failed: 0 };
  }

  const admin = createAdminClient();

  const [{ data: conversation }, { data: members }] = await Promise.all([
    admin
      .from("conversations")
      .select("id, is_group, name")
      .eq("id", conversationId)
      .maybeSingle(),
    admin
      .from("conversation_members")
      .select("user_id")
      .eq("conversation_id", conversationId)
      .neq("user_id", senderId),
  ]);

  const recipientIds = (members ?? []).map((m) => m.user_id);
  if (recipientIds.length === 0) {
    return { sent: 0, failed: 0 };
  }

  const { data: subscriptions } = await admin
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .in("user_id", recipientIds);

  if (!subscriptions || subscriptions.length === 0) {
    return { sent: 0, failed: 0 };
  }

  const isEncrypted = content.startsWith("e2ee:v1:");
  const preview = isEncrypted
    ? "Nuevo mensaje cifrado"
    : truncatePreview(content);
  const title = conversation?.is_group
    ? conversation.name?.trim() || "Grupo privado"
    : senderDisplayName;
  const body = conversation?.is_group
    ? `${senderDisplayName}: ${preview}`
    : preview;

  const payload = JSON.stringify({
    title,
    body,
    url: `/chat/${conversationId}`,
    conversationId,
  });

  const staleSubscriptionIds: string[] = [];
  let sent = 0;
  let failed = 0;

  await Promise.allSettled(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          payload,
          {
            TTL: 86400,
            urgency: "high",
          },
        );
        sent += 1;
      } catch (err) {
        failed += 1;
        const statusCode =
          typeof err === "object" && err !== null && "statusCode" in err
            ? Number((err as { statusCode?: unknown }).statusCode)
            : 0;

        if (statusCode === 404 || statusCode === 410) {
          staleSubscriptionIds.push(sub.id);
        }
      }
    }),
  );

  if (staleSubscriptionIds.length > 0) {
    await admin
      .from("push_subscriptions")
      .delete()
      .in("id", staleSubscriptionIds);
  }

  return { sent, failed };
}
