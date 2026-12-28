"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Clock, Lock, Send, Users } from "lucide-react";
import { sendMessageAction } from "@/app/actions/chat";
import {
  getMyConversationKeyAction,
  saveConversationKeysAction,
  saveE2eePublicKeyAction,
} from "@/app/actions/e2ee";
import {
  formatDayLabel,
  formatMessageTime,
  getInitials,
  getLocalDayKey,
} from "@/lib/chat/format";
import type { ChatMessage, ConversationDetail } from "@/lib/chat/types";
import {
  decryptMessageText,
  encryptMessageText,
  generateIdentityKeyPair,
  generateRawConversationKeyBytes,
  isEncryptedContent,
  loadLocalIdentity,
  unwrapConversationKey,
  wrapConversationKeyForMember,
} from "@/lib/e2ee/crypto";
import { createClient } from "@/lib/supabase/client";

interface ChatRoomProps {
  conversation: ConversationDetail;
  currentUserId: string;
}

export function ChatRoom({ conversation, currentUserId }: ChatRoomProps) {
  const [messages, setMessages] = useState<ChatMessage[]>(
    conversation.messages,
  );
  const [decryptedMap, setDecryptedMap] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState("");
  const [sendError, setSendError] = useState<string | null>(null);
  const [realtimeStatus, setRealtimeStatus] = useState<
    "connecting" | "connected" | "error"
  >("connecting");
  const [e2eeActive, setE2eeActive] = useState(false);

  const mainRef = useRef<HTMLElement>(null);
  const messagesContainerRef = useRef<HTMLElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const hasMountedRef = useRef(false);
  const aesKeyRef = useRef<CryptoKey | null>(null);
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  const memberMap = useMemo(() => {
    return new Map(conversation.members.map((m) => [m.id, m]));
  }, [conversation.members]);

  // Keep chat pinned inside iOS visualViewport when software keyboard opens,
  // and reset any residual window scroll so the input never floats upward.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;

    function syncViewport() {
      const el = mainRef.current;
      if (!el || !vv) return;
      const isKbOpen = window.innerHeight - vv.height > 100;
      setKeyboardOpen(isKbOpen);

      if (isKbOpen) {
        el.style.top = `${vv.offsetTop}px`;
        el.style.height = `${vv.height}px`;
        el.style.bottom = "auto";
      } else {
        el.style.top = "";
        el.style.height = "";
        el.style.bottom = "";
        if (window.scrollY !== 0) {
          window.scrollTo(0, 0);
        }
      }
    }

    vv.addEventListener("resize", syncViewport);
    vv.addEventListener("scroll", syncViewport);
    return () => {
      vv.removeEventListener("resize", syncViewport);
      vv.removeEventListener("scroll", syncViewport);
    };
  }, []);

  // Scroll ONLY the inner messages container (avoids iOS scrollIntoView outer viewport bug)
  useEffect(() => {
    const container = messagesContainerRef.current;
    if (!container) return;
    const behavior: ScrollBehavior = hasMountedRef.current ? "smooth" : "auto";
    hasMountedRef.current = true;
    container.scrollTo({ top: container.scrollHeight, behavior });
  }, [messages.length]);

  // Initialize E2EE AES-GCM 256 conversation key & decrypt existing messages
  useEffect(() => {
    let active = true;

    async function initE2ee() {
      try {
        let local = await loadLocalIdentity(currentUserId);
        const me = conversation.members.find((m) => m.id === currentUserId);

        // First device ever: auto-generate ECDH P-256 identity keypair & publish public key
        if (!local && !me?.e2ee_public_key) {
          local = await generateIdentityKeyPair(currentUserId);
          await saveE2eePublicKeyAction(JSON.stringify(local.publicJwk));
        }

        if (!local || !active) return;

        let convKey: CryptoKey | null = null;

        if (conversation.myConversationKey) {
          convKey = await unwrapConversationKey({
            encrypted_key: conversation.myConversationKey.encrypted_key,
            sender_public_key: conversation.myConversationKey.sender_public_key,
            iv: conversation.myConversationKey.iv,
            myPrivateJwk: local.privateJwk,
          });
        } else {
          // Check if every member has a published public key so we can bootstrap E2EE
          const myPublicStr = JSON.stringify(local.publicJwk);
          const resolvedMembers = conversation.members.map((m) => ({
            ...m,
            e2ee_public_key:
              m.id === currentUserId
                ? (m.e2ee_public_key ?? myPublicStr)
                : m.e2ee_public_key,
          }));

          const allHaveKeys = resolvedMembers.every((m) =>
            Boolean(m.e2ee_public_key),
          );

          if (allHaveKeys) {
            const rawBytes = generateRawConversationKeyBytes();
            const wrappedList = await Promise.all(
              resolvedMembers.map(async (member) => {
                const wrapped = await wrapConversationKeyForMember({
                  rawKeyBytes: rawBytes,
                  senderPrivateJwk: local.privateJwk,
                  senderPublicJwk: local.publicJwk,
                  recipientPublicKeyStr: member.e2ee_public_key!,
                });
                return {
                  user_id: member.id,
                  ...wrapped,
                };
              }),
            );

            const saved = await saveConversationKeysAction({
              conversationId: conversation.id,
              keys: wrappedList,
            });

            // Never encrypt with an unsaved ephemeral key — only activate E2EE if persisted in DB
            if (saved.ok && saved.myKey) {
              convKey = await unwrapConversationKey({
                encrypted_key: saved.myKey.encrypted_key,
                sender_public_key: saved.myKey.sender_public_key,
                iv: saved.myKey.iv,
                myPrivateJwk: local.privateJwk,
              });
            }
          }
        }

        if (!convKey || !active) return;

        aesKeyRef.current = convKey;
        setE2eeActive(true);

        // Decrypt any encrypted historical messages
        const encryptedMsgs = conversation.messages.filter((m) =>
          isEncryptedContent(m.content),
        );
        if (encryptedMsgs.length > 0) {
          const entries = await Promise.all(
            encryptedMsgs.map(async (m) => [
              m.id,
              await decryptMessageText(convKey, m.content),
            ]),
          );
          if (active) {
            setDecryptedMap((prev) => ({
              ...prev,
              ...Object.fromEntries(entries),
            }));
          }
        }
      } catch {
        // Keep chat operational even if local key is awaiting restore on a new device
      }
    }

    void initE2ee();
    return () => {
      active = false;
    };
  }, [
    conversation.id,
    conversation.members,
    conversation.messages,
    conversation.myConversationKey,
    currentUserId,
  ]);

  // Supabase Realtime subscription for INSERT events in this conversation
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
        .channel(`conversation:${conversation.id}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "messages",
            filter: `conversation_id=eq.${conversation.id}`,
          },
          async (payload) => {
            const incoming = payload.new as ChatMessage;

            if (isEncryptedContent(incoming.content)) {
              let keyToUse = aesKeyRef.current;

              // If peer just created conversation_keys after we opened the room, fetch & unwrap now
              if (!keyToUse) {
                try {
                  const [local, myKey] = await Promise.all([
                    loadLocalIdentity(currentUserId),
                    getMyConversationKeyAction(conversation.id),
                  ]);
                  if (local && myKey) {
                    keyToUse = await unwrapConversationKey({
                      encrypted_key: myKey.encrypted_key,
                      sender_public_key: myKey.sender_public_key,
                      iv: myKey.iv,
                      myPrivateJwk: local.privateJwk,
                    });
                    aesKeyRef.current = keyToUse;
                    if (active) setE2eeActive(true);
                  }
                } catch {
                  // Ignore unwrap failure
                }
              }

              if (keyToUse) {
                const plain = await decryptMessageText(
                  keyToUse,
                  incoming.content,
                );
                if (active) {
                  setDecryptedMap((prev) => ({ ...prev, [incoming.id]: plain }));
                }
              }
            }

            if (!active) return;
            setMessages((prev) => {
              if (prev.some((m) => m.id === incoming.id)) {
                return prev;
              }
              return [...prev, incoming];
            });
          },
        )
        .subscribe((status) => {
          if (!active) return;
          if (status === "SUBSCRIBED") {
            setRealtimeStatus("connected");
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            setRealtimeStatus("error");
          } else {
            setRealtimeStatus("connecting");
          }
        });
    }

    void connectRealtime();

    return () => {
      active = false;
      authSubscription.unsubscribe();
      if (channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [conversation.id, currentUserId]);

  // Re-fetch missed messages when returning to the PWA from iPhone background
  useEffect(() => {
    const supabase = createClient();
    let active = true;

    async function syncMissedMessages() {
      if (document.visibilityState !== "visible") return;
      const { data } = await supabase
        .from("messages")
        .select("id, conversation_id, sender_id, content, created_at")
        .eq("conversation_id", conversation.id)
        .order("created_at", { ascending: false })
        .limit(50);

      if (!active || !data || data.length === 0) return;

      const fresh = [...data].reverse();
      if (aesKeyRef.current) {
        const enc = fresh.filter((m) => isEncryptedContent(m.content));
        if (enc.length > 0) {
          const entries = await Promise.all(
            enc.map(async (m) => [
              m.id,
              await decryptMessageText(aesKeyRef.current!, m.content),
            ]),
          );
          if (active) {
            setDecryptedMap((prev) => ({
              ...prev,
              ...Object.fromEntries(entries),
            }));
          }
        }
      }

      if (!active) return;
      setMessages((prev) => {
        const byId = new Map(prev.map((m) => [m.id, m]));
        for (const msg of fresh) {
          byId.set(msg.id, msg);
        }
        return Array.from(byId.values()).sort(
          (a, b) =>
            new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
        );
      });
    }

    document.addEventListener("visibilitychange", syncMissedMessages);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", syncMissedMessages);
    };
  }, [conversation.id]);

  function resizeTextarea(el: HTMLTextAreaElement | null) {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }

  async function handleSend() {
    const plaintext = draft.trim();
    if (!plaintext) return;

    const optimisticId = `optimistic-${crypto.randomUUID()}`;
    const optimisticMsg: ChatMessage = {
      id: optimisticId,
      conversation_id: conversation.id,
      sender_id: currentUserId,
      content: plaintext,
      created_at: new Date().toISOString(),
      optimistic: true,
    };

    // Optimistic UI: appear in 0ms and clear input immediately
    setSendError(null);
    setDraft("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
    setMessages((prev) => [...prev, optimisticMsg]);

    let wireContent = plaintext;
    if (aesKeyRef.current) {
      try {
        wireContent = await encryptMessageText(aesKeyRef.current, plaintext);
      } catch {
        wireContent = plaintext;
      }
    }

    const result = await sendMessageAction({
      conversationId: conversation.id,
      content: wireContent,
    });

    if (!result.ok || !result.message) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
      setDraft(plaintext);
      setSendError(result.error ?? "No se pudo enviar el mensaje.");
      return;
    }

    const savedMessage = result.message;
    if (isEncryptedContent(savedMessage.content)) {
      setDecryptedMap((prev) => ({ ...prev, [savedMessage.id]: plaintext }));
    }

    setMessages((prev) => {
      const alreadyHasReal = prev.some((m) => m.id === savedMessage.id);
      if (alreadyHasReal) {
        return prev.filter((m) => m.id !== optimisticId);
      }
      return prev.map((m) => (m.id === optimisticId ? savedMessage : m));
    });
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void handleSend();
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void handleSend();
    }
  }

  function getDisplayContent(msg: ChatMessage): string {
    if (msg.optimistic) return msg.content;
    if (!isEncryptedContent(msg.content)) return msg.content;
    return decryptedMap[msg.id] ?? "🔒 Mensaje cifrado (restaurá tu PIN en Cuenta)";
  }

  return (
    <main
      ref={mainRef}
      className="fixed inset-0 mx-auto flex w-full max-w-md flex-col overflow-hidden bg-background"
    >
      {/* Top header with clearance below iOS status bar / Dynamic Island */}
      <header className="relative z-30 flex shrink-0 items-center gap-3 border-b border-zinc-800/80 bg-zinc-950 px-3 pt-[calc(env(safe-area-inset-top)+0.875rem)] pb-3">
        <Link
          href="/chat"
          prefetch={false}
          aria-label="Volver a la lista de chats"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-zinc-200 transition-colors hover:bg-zinc-900 active:bg-zinc-800"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </Link>

        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
            conversation.is_group
              ? "border border-sky-500/25 bg-sky-500/15 text-sky-300"
              : "bg-zinc-800 text-zinc-100"
          }`}
        >
          {conversation.is_group ? (
            <Users className="h-4 w-4" aria-hidden="true" />
          ) : (
            getInitials(conversation.title)
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h1 className="truncate text-sm font-semibold text-zinc-50">
              {conversation.title}
            </h1>
            {e2eeActive && (
              <span
                title="Cifrado de extremo a extremo activo"
                className="inline-flex shrink-0 items-center text-emerald-400"
              >
                <Lock className="h-3 w-3" aria-label="Cifrado de extremo a extremo" />
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 text-xs text-zinc-400">
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                realtimeStatus === "connected"
                  ? "bg-emerald-400"
                  : realtimeStatus === "error"
                    ? "bg-rose-400"
                    : "bg-amber-400"
              }`}
              aria-hidden="true"
            />
            <span className="truncate">
              {realtimeStatus === "error"
                ? "Reconectando..."
                : conversation.subtitle}
            </span>
          </div>
        </div>
      </header>

      {/* Scrollable message stream */}
      <section
        ref={messagesContainerRef}
        aria-label="Mensajes"
        className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 space-y-1.5"
      >
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center px-6">
            <p className="rounded-2xl border border-zinc-800/80 bg-zinc-900/50 px-4 py-3 text-xs text-zinc-400">
              {e2eeActive
                ? "🔒 Los mensajes de este chat están cifrados de extremo a extremo."
                : "Todavía no hay mensajes en esta conversación. Escribí el primero abajo."}
            </p>
          </div>
        ) : (
          messages.map((msg, index) => {
            const isOwn = msg.sender_id === currentUserId;
            const prev = index > 0 ? messages[index - 1] : null;

            const currentDayKey = getLocalDayKey(msg.created_at);
            const prevDayKey = prev ? getLocalDayKey(prev.created_at) : null;
            const showDayDivider = currentDayKey !== prevDayKey;

            const isSameSenderAsPrev =
              !showDayDivider &&
              prev !== null &&
              prev.sender_id === msg.sender_id &&
              new Date(msg.created_at).getTime() -
                new Date(prev.created_at).getTime() <
                5 * 60 * 1000;

            const sender = memberMap.get(msg.sender_id);
            const showSenderName =
              conversation.is_group && !isOwn && !isSameSenderAsPrev;

            return (
              <div key={msg.id}>
                {showDayDivider && (
                  <div className="my-4 flex justify-center">
                    <span className="rounded-full border border-zinc-800 bg-zinc-900/80 px-3 py-0.5 text-[11px] font-medium text-zinc-400">
                      {formatDayLabel(msg.created_at)}
                    </span>
                  </div>
                )}

                <div
                  className={`flex flex-col ${isOwn ? "items-end" : "items-start"} ${
                    isSameSenderAsPrev ? "mt-0.5" : "mt-2.5"
                  }`}
                >
                  {showSenderName && (
                    <span className="mb-1 ml-2 text-[11px] font-medium text-sky-400">
                      {sender?.display_name ?? "Usuario"}
                    </span>
                  )}

                  <div
                    className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-[15px] leading-relaxed break-words whitespace-pre-wrap transition-opacity ${
                      isOwn
                        ? `rounded-br-md bg-sky-500 text-zinc-950 ${msg.optimistic ? "opacity-75" : "opacity-100"}`
                        : "rounded-bl-md border border-zinc-800/80 bg-zinc-900 text-zinc-100"
                    }`}
                  >
                    <span>{getDisplayContent(msg)}</span>
                    <span
                      className={`ml-2 inline-flex items-center gap-0.5 align-bottom text-[10px] ${
                        isOwn ? "text-zinc-900/70" : "text-zinc-500"
                      }`}
                    >
                      <time dateTime={msg.created_at}>
                        {formatMessageTime(msg.created_at)}
                      </time>
                      {isOwn &&
                        (msg.optimistic ? (
                          <Clock className="h-2.5 w-2.5" aria-label="Enviando" />
                        ) : (
                          <Check className="h-2.5 w-2.5" aria-label="Enviado" />
                        ))}
                    </span>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </section>

      {/* Fixed bottom composer sitting flush above iOS home indicator */}
      <footer
        className={`relative z-20 shrink-0 border-t border-zinc-800/80 bg-zinc-950 px-3 pt-2.5 ${
          keyboardOpen
            ? "pb-2.5"
            : "pb-[max(0.625rem,calc(env(safe-area-inset-bottom)-0.625rem))]"
        }`}
      >
        {sendError && (
          <p role="alert" className="mb-2 px-1 text-xs text-rose-400">
            {sendError}
          </p>
        )}

        <form onSubmit={handleSubmit} className="flex items-end gap-2">
          <textarea
            ref={textareaRef}
            rows={1}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              resizeTextarea(e.target);
            }}
            onBlur={() => {
              window.setTimeout(() => {
                if (window.scrollY !== 0) {
                  window.scrollTo(0, 0);
                }
              }, 80);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Escribí un mensaje..."
            aria-label="Mensaje"
            maxLength={4000}
            enterKeyHint="send"
            className="max-h-32 min-h-11 flex-1 resize-none rounded-2xl border border-zinc-800 bg-zinc-900 px-4 py-2.5 text-base leading-6 text-zinc-50 placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none"
          />

          <button
            type="submit"
            disabled={draft.trim().length === 0}
            aria-label="Enviar mensaje"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-sky-500 text-zinc-950 transition-colors hover:bg-sky-400 active:bg-sky-600 disabled:bg-zinc-800 disabled:text-zinc-500"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
          </button>
        </form>
      </footer>
    </main>
  );
}
