"use client";

import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Search, User, Users, X } from "lucide-react";
import { createConversationAction } from "@/app/actions/chat";
import { getInitials } from "@/lib/chat/format";
import type { ChatMember } from "@/lib/chat/types";

interface NewChatModalProps {
  open: boolean;
  onClose: () => void;
  contacts: ChatMember[];
}

export function NewChatModal({ open, onClose, contacts }: NewChatModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const router = useRouter();

  const [mode, setMode] = useState<"direct" | "group">("direct");
  const [query, setQuery] = useState("");
  const [groupName, setGroupName] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activeDirectId, setActiveDirectId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Fallback for browsers without native <dialog closedby="any"> (e.g. Safari)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if ("closedBy" in HTMLDialogElement.prototype) return;

    function handleBackdropClick(event: MouseEvent) {
      if (!dialog || event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) {
        dialog.close();
      }
    }

    dialog.addEventListener("click", handleBackdropClick);
    return () => dialog.removeEventListener("click", handleBackdropClick);
  }, []);

  const filteredContacts = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter(
      (c) =>
        c.display_name.toLowerCase().includes(q) ||
        c.username.toLowerCase().includes(q),
    );
  }, [contacts, query]);

  function resetAndClose() {
    setError(null);
    setQuery("");
    setGroupName("");
    setSelectedIds([]);
    setActiveDirectId(null);
    setMode("direct");
    onClose();
  }

  function toggleMember(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  function handleStartDirect(memberId: string) {
    setError(null);
    setActiveDirectId(memberId);
    startTransition(async () => {
      const result = await createConversationAction({
        isGroup: false,
        memberIds: [memberId],
      });
      setActiveDirectId(null);
      if (!result.ok || !result.conversationId) {
        setError(result.error ?? "No se pudo abrir el chat.");
        return;
      }
      resetAndClose();
      router.push(`/chat/${result.conversationId}`);
    });
  }

  function handleCreateGroup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await createConversationAction({
        isGroup: true,
        name: groupName,
        memberIds: selectedIds,
      });
      if (!result.ok || !result.conversationId) {
        setError(result.error ?? "No se pudo crear el grupo.");
        return;
      }
      resetAndClose();
      router.push(`/chat/${result.conversationId}`);
    });
  }

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as Record<string, string>)}
      aria-labelledby={titleId}
      onClose={resetAndClose}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-zinc-800 bg-zinc-950 p-0 text-zinc-50 shadow-2xl"
    >
      <div className="flex max-h-[85dvh] flex-col">
        <header className="flex items-center justify-between border-b border-zinc-800/80 px-4 py-3.5">
          <h2 id={titleId} className="text-base font-semibold text-zinc-50">
            Nuevo chat
          </h2>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Cerrar"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>

        <div className="p-4 space-y-3 border-b border-zinc-800/80">
          <div
            role="tablist"
            aria-label="Tipo de conversación"
            className="grid grid-cols-2 gap-1.5 rounded-xl bg-zinc-900 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "direct"}
              onClick={() => {
                setMode("direct");
                setError(null);
              }}
              className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition-colors ${
                mode === "direct"
                  ? "bg-zinc-800 text-zinc-50"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <User className="h-3.5 w-3.5" aria-hidden="true" />
              Chat 1 a 1
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "group"}
              onClick={() => {
                setMode("group");
                setError(null);
              }}
              className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition-colors ${
                mode === "group"
                  ? "bg-zinc-800 text-zinc-50"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              Nuevo grupo
            </button>
          </div>

          {mode === "group" && (
            <div className="space-y-1">
              <label
                htmlFor="group-name"
                className="block text-xs font-medium text-zinc-400"
              >
                Nombre del grupo
              </label>
              <input
                id="group-name"
                type="text"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                maxLength={60}
                placeholder="Ej: Familia, Equipo..."
                className="h-11 w-full rounded-xl border border-zinc-800 bg-zinc-900/90 px-3.5 text-base text-zinc-50 placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none"
              />
            </div>
          )}

          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              enterKeyHint="search"
              placeholder="Buscar por nombre o @usuario..."
              aria-label="Buscar usuarios"
              className="h-11 w-full rounded-xl border border-zinc-800 bg-zinc-900/90 pl-10 pr-3.5 text-base text-zinc-50 placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300"
            >
              {error}
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-2 py-2">
          {contacts.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-zinc-400">
              Todavía no hay otros usuarios registrados. Generá un código de
              invitación desde el panel del Owner para sumar personas.
            </p>
          ) : filteredContacts.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-zinc-400">
              No se encontraron usuarios para &ldquo;{query}&rdquo;.
            </p>
          ) : (
            <ul className="space-y-1">
              {filteredContacts.map((contact) => {
                const isSelected = selectedIds.includes(contact.id);
                const isOpening = isPending && activeDirectId === contact.id;

                return (
                  <li key={contact.id}>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        mode === "direct"
                          ? handleStartDirect(contact.id)
                          : toggleMember(contact.id)
                      }
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                        isSelected
                          ? "bg-sky-500/15"
                          : "hover:bg-zinc-900 active:bg-zinc-800"
                      }`}
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-xs font-semibold text-zinc-200">
                        {getInitials(contact.display_name)}
                      </span>

                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-zinc-100">
                          {contact.display_name}
                        </span>
                        <span className="block truncate text-xs text-zinc-400">
                          @{contact.username}
                        </span>
                      </span>

                      {mode === "direct" ? (
                        isOpening ? (
                          <Loader2
                            className="h-4 w-4 shrink-0 animate-spin text-sky-400"
                            aria-hidden="true"
                          />
                        ) : null
                      ) : (
                        <span
                          aria-hidden="true"
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                            isSelected
                              ? "border-sky-400 bg-sky-500 text-zinc-950"
                              : "border-zinc-700 bg-zinc-900"
                          }`}
                        >
                          {isSelected && <Check className="h-3 w-3 stroke-[3]" />}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {mode === "group" && (
          <form
            onSubmit={handleCreateGroup}
            className="border-t border-zinc-800/80 p-4"
          >
            <button
              type="submit"
              disabled={
                isPending ||
                selectedIds.length === 0 ||
                groupName.trim().length < 2
              }
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 text-sm font-semibold text-zinc-950 transition-colors hover:bg-sky-400 disabled:opacity-50"
            >
              {isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Creando grupo...
                </>
              ) : (
                `Crear grupo (${selectedIds.length})`
              )}
            </button>
          </form>
        )}
      </div>
    </dialog>
  );
}
