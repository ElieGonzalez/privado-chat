"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  LogOut,
  MessageSquarePlus,
  Settings,
  Shield,
  Users,
} from "lucide-react";
import { logoutAction } from "@/app/actions/auth";
import { saveE2eePublicKeyAction } from "@/app/actions/e2ee";
import { NewChatModal } from "@/components/chat/new-chat-modal";
import { PushNotificationBanner } from "@/components/pwa/push-notification-button";
import { formatConversationTime, getInitials } from "@/lib/chat/format";
import type {
  ChatMember,
  ChatMessage,
  ConversationListItem,
} from "@/lib/chat/types";
import {
  generateIdentityKeyPair,
  isEncryptedContent,
  loadLocalIdentity,
} from "@/lib/e2ee/crypto";
import { createClient } from "@/lib/supabase/client";

interface ChatListClientProps {
  currentUser: {
    id: string;
    displayName: string;
    username: string;
    isOwner: boolean;
    hasE2eePublicKey: boolean;
  };
  initialConversations: ConversationListItem[];
  contacts: ChatMember[];
}

export function ChatListClient({
  currentUser,
  initialConversations,
  contacts,
}: ChatListClientProps) {
  const router = useRouter();
  const [liveLastMessages, setLiveLastMessages] = useState<
    Record<string, ChatMessage>
  >({});
  const [modalOpen, setModalOpen] = useState(false);

  const knownIdsRef = useRef<Set<string>>(new Set());

  // Auto-bootstrap E2EE public key on a user's first device so peers can start E2EE chats immediately
  useEffect(() => {
    let active = true;
    async function ensureE2eeKey() {
      try {
        const local = await loadLocalIdentity(currentUser.id);
        if (!active) return;
        if (!local && !currentUser.hasE2eePublicKey) {
          const record = await generateIdentityKeyPair(currentUser.id);
          await saveE2eePublicKeyAction(JSON.stringify(record.publicJwk));
        }
      } catch {
        // Non-blocking
      }
    }
    void ensureE2eeKey();
    return () => {
      active = false;
    };
  }, [currentUser.id, currentUser.hasE2eePublicKey]);

  const conversations = useMemo(() => {
    const merged = initialConversations.map((conv) => {
      const liveMsg = liveLastMessages[conv.id];
      if (!liveMsg) return conv;
      const existingTime = conv.last_message
        ? new Date(conv.last_message.created_at).getTime()
        : 0;
      const liveTime = new Date(liveMsg.created_at).getTime();
      return liveTime >= existingTime ? { ...conv, last_message: liveMsg } : conv;
    });

    return merged.sort((a, b) => {
      const tA = new Date(a.last_message?.created_at ?? a.created_at).getTime();
      const tB = new Date(b.last_message?.created_at ?? b.created_at).getTime();
      return tB - tA;
    });
  }, [initialConversations, liveLastMessages]);

  useEffect(() => {
    knownIdsRef.current = new Set(initialConversations.map((c) => c.id));
  }, [initialConversations]);

  // Live preview updates on /chat via Supabase Realtime
  useEffect(() => {
    const supabase = createClient();
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    const {
      data: { subscription: authSubscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.access_token) {
        supabase.realtime.setAuth(session.access_token);
      }
    });

    async function connectRealtime() {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!active) return;

      if (session?.access_token) {
        supabase.realtime.setAuth(session.access_token);
      }

      channel = supabase
        .channel("chat-list-messages")
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "messages",
          },
          (payload) => {
            const incoming = payload.new as ChatMessage;
            setLiveLastMessages((prev) => ({
              ...prev,
              [incoming.conversation_id]: incoming,
            }));

            if (!knownIdsRef.current.has(incoming.conversation_id)) {
              router.refresh();
            }
          },
        )
        .subscribe();
    }

    void connectRealtime();

    return () => {
      active = false;
      authSubscription.unsubscribe();
      if (channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [router]);

  function getPreviewText(conv: ConversationListItem): string {
    if (!conv.last_message) {
      return "Sin mensajes todavía";
    }
    const rawText = isEncryptedContent(conv.last_message.content)
      ? "🔒 Mensaje cifrado"
      : conv.last_message.content;

    if (conv.last_message.sender_id === currentUser.id) {
      return `Vos: ${rawText}`;
    }
    if (conv.is_group) {
      const sender = conv.members.find(
        (m) => m.id === conv.last_message?.sender_id,
      );
      if (sender) {
        return `${sender.display_name}: ${rawText}`;
      }
    }
    return rawText;
  }

  return (
    <main className="fixed inset-0 mx-auto flex w-full max-w-md flex-col overflow-hidden bg-background">
      <header className="relative z-30 flex shrink-0 items-center justify-between gap-3 border-b border-zinc-800/80 bg-zinc-950 px-4 pt-[calc(env(safe-area-inset-top)+0.875rem)] pb-3.5">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-zinc-50">
            Privado
          </h1>
          <p className="truncate text-xs text-zinc-400">
            {currentUser.displayName} · @{currentUser.username}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {currentUser.isOwner && (
            <Link
              href="/admin"
              aria-label="Panel de invitaciones"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-sky-500/30 bg-sky-500/10 text-sky-300 transition-colors hover:bg-sky-500/20"
            >
              <Shield className="h-4 w-4" aria-hidden="true" />
            </Link>
          )}

          <Link
            href="/settings"
            aria-label="Cuenta y seguridad"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900/80 text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
          >
            <Settings className="h-4 w-4" aria-hidden="true" />
          </Link>

          <button
            type="button"
            onClick={() => setModalOpen(true)}
            aria-label="Nuevo chat"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500 text-zinc-950 transition-colors hover:bg-sky-400 active:bg-sky-600"
          >
            <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
          </button>

          <form action={logoutAction}>
            <button
              type="submit"
              aria-label="Cerrar sesión"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900/80 text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </div>
      </header>

      <PushNotificationBanner />

      <div className="flex-1 overflow-y-auto overscroll-contain px-3 py-2 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {conversations.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center space-y-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-900/70 text-sky-400">
              <MessageSquarePlus className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-medium text-zinc-100">
                No tenés chats todavía
              </h2>
              <p className="text-sm text-zinc-400">
                Iniciá una conversación 1 a 1 o creá un grupo privado.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-sky-500 px-5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-sky-400"
            >
              <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
              Nuevo chat
            </button>
          </div>
        ) : (
          <ul className="space-y-1">
            {conversations.map((conv) => {
              const timeLabel = formatConversationTime(
                conv.last_message?.created_at ?? conv.created_at,
              );

              return (
                <li key={conv.id}>
                  <Link
                    href={`/chat/${conv.id}`}
                    prefetch={false}
                    className="flex items-center gap-3.5 rounded-2xl px-3 py-3 transition-colors hover:bg-zinc-900/80 active:bg-zinc-800/80"
                  >
                    <div
                      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
                        conv.is_group
                          ? "bg-sky-500/15 text-sky-300 border border-sky-500/25"
                          : "bg-zinc-800 text-zinc-100"
                      }`}
                    >
                      {conv.is_group ? (
                        <Users className="h-5 w-5" aria-hidden="true" />
                      ) : (
                        getInitials(conv.title)
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <h2 className="truncate text-sm font-semibold text-zinc-100">
                          {conv.title}
                        </h2>
                        <time
                          dateTime={
                            conv.last_message?.created_at ?? conv.created_at
                          }
                          className="shrink-0 text-[11px] text-zinc-500"
                        >
                          {timeLabel}
                        </time>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-zinc-400">
                        {getPreviewText(conv)}
                      </p>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <NewChatModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        contacts={contacts}
      />
    </main>
  );
}
