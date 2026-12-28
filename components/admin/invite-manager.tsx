"use client";

import { useState, useTransition } from "react";
import {
  Check,
  Copy,
  Link2,
  Loader2,
  Plus,
  Trash2,
  UserCheck,
} from "lucide-react";
import {
  createInviteCodeAction,
  revokeInviteCodeAction,
} from "@/app/actions/admin";

export interface InviteCodeItem {
  code: string;
  is_used: boolean;
  created_at: string;
  used_at: string | null;
  used_by_profile: {
    display_name: string;
    username: string;
  } | null;
}

interface InviteManagerProps {
  invites: InviteCodeItem[];
}

function formatDate(iso: string | null): string {
  if (!iso) return "";
  return new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function InviteManager({ invites }: InviteManagerProps) {
  const [isCreating, startCreating] = useTransition();
  const [revokingCode, setRevokingCode] = useState<string | null>(null);
  const [latestCode, setLatestCode] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const availableCount = invites.filter((item) => !item.is_used).length;
  const usedCount = invites.length - availableCount;

  async function copyToClipboard(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, 2000);
    } catch {
      setError("No se pudo copiar al portapapeles.");
    }
  }

  function handleGenerate() {
    setError(null);
    startCreating(async () => {
      const result = await createInviteCodeAction();
      if (!result.ok || !result.code) {
        setError(result.error ?? "No se pudo generar el código.");
        return;
      }
      setLatestCode(result.code);
    });
  }

  async function handleRevoke(code: string) {
    setError(null);
    setRevokingCode(code);
    const result = await revokeInviteCodeAction(code);
    setRevokingCode(null);
    if (!result.ok) {
      setError(result.error ?? "No se pudo revocar el código.");
      return;
    }
    if (latestCode === code) {
      setLatestCode(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-4">
          <p className="text-xs text-zinc-400">Disponibles</p>
          <p className="mt-1 text-2xl font-semibold text-emerald-400">
            {availableCount}
          </p>
        </div>
        <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-4">
          <p className="text-xs text-zinc-400">Usados</p>
          <p className="mt-1 text-2xl font-semibold text-zinc-200">
            {usedCount}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={handleGenerate}
        disabled={isCreating}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 text-sm font-semibold text-zinc-950 transition-colors hover:bg-sky-400 active:bg-sky-600 disabled:opacity-60"
      >
        {isCreating ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Generando código...
          </>
        ) : (
          <>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Generar código de invitación
          </>
        )}
      </button>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300"
        >
          {error}
        </div>
      )}

      {latestCode && (
        <div
          role="status"
          className="rounded-2xl border border-sky-500/30 bg-sky-500/10 p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-sky-300">
              Nuevo código generado
            </span>
            <span className="font-mono text-lg font-semibold tracking-wider text-zinc-50">
              {latestCode}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => copyToClipboard(latestCode, `new-code-${latestCode}`)}
              className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-sky-500/30 bg-zinc-950/60 text-xs font-medium text-zinc-100 hover:bg-zinc-900"
            >
              {copiedKey === `new-code-${latestCode}` ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  Copiado
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copiar código
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() =>
                copyToClipboard(
                  `${window.location.origin}/onboarding?code=${encodeURIComponent(latestCode)}`,
                  `new-link-${latestCode}`,
                )
              }
              className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-sky-500/30 bg-zinc-950/60 text-xs font-medium text-zinc-100 hover:bg-zinc-900"
            >
              {copiedKey === `new-link-${latestCode}` ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  Link copiado
                </>
              ) : (
                <>
                  <Link2 className="h-3.5 w-3.5" />
                  Copiar link
                </>
              )}
            </button>
          </div>
        </div>
      )}

      <section aria-label="Listado de códigos" className="space-y-3">
        <h2 className="text-xs font-medium uppercase tracking-wider text-zinc-400">
          Códigos creados ({invites.length})
        </h2>

        {invites.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-800 p-6 text-center text-sm text-zinc-400">
            Todavía no generaste ningún código de invitación.
          </div>
        ) : (
          <ul className="space-y-2.5">
            {invites.map((item) => {
              const isRevoking = revokingCode === item.code;

              return (
                <li
                  key={item.code}
                  className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-base font-semibold tracking-wider text-zinc-100">
                      {item.code}
                    </span>
                    <span
                      className={
                        item.is_used
                          ? "rounded-full border border-zinc-700 bg-zinc-800 px-2.5 py-0.5 text-xs font-medium text-zinc-300"
                          : "rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-300"
                      }
                    >
                      {item.is_used ? "Usado" : "Disponible"}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
                    <span>Creado: {formatDate(item.created_at)}</span>
                    {item.is_used && item.used_at && (
                      <span>Usado: {formatDate(item.used_at)}</span>
                    )}
                  </div>

                  {item.is_used && item.used_by_profile && (
                    <div className="flex items-center gap-2 rounded-xl bg-zinc-950/60 px-3 py-2 text-xs text-zinc-300">
                      <UserCheck
                        className="h-3.5 w-3.5 shrink-0 text-sky-400"
                        aria-hidden="true"
                      />
                      <span>
                        Usado por{" "}
                        <strong className="font-medium text-zinc-100">
                          {item.used_by_profile.display_name}
                        </strong>{" "}
                        <span className="text-zinc-400">
                          (@{item.used_by_profile.username})
                        </span>
                      </span>
                    </div>
                  )}

                  {!item.is_used && (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          copyToClipboard(item.code, `code-${item.code}`)
                        }
                        className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950/60 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
                      >
                        {copiedKey === `code-${item.code}` ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                            Copiado
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Código
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          copyToClipboard(
                            `${window.location.origin}/onboarding?code=${encodeURIComponent(item.code)}`,
                            `link-${item.code}`,
                          )
                        }
                        className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950/60 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
                      >
                        {copiedKey === `link-${item.code}` ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                            Copiado
                          </>
                        ) : (
                          <>
                            <Link2 className="h-3.5 w-3.5" />
                            Link
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRevoke(item.code)}
                        disabled={isRevoking}
                        aria-label={`Revocar código ${item.code}`}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:border-rose-500/40 hover:text-rose-400 disabled:opacity-50"
                      >
                        {isRevoking ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
