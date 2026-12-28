"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { startAuthentication } from "@simplewebauthn/browser";
import type { PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";
import { Loader2, LogOut, ScanFace } from "lucide-react";
import { logoutAction } from "@/app/actions/auth";

interface VerifyFaceIdCardProps {
  displayName: string;
}

export function VerifyFaceIdCard({ displayName }: VerifyFaceIdCardProps) {
  const router = useRouter();
  const [isVerifying, setIsVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleVerify() {
    if (isVerifying) return;
    setIsVerifying(true);
    setError(null);

    try {
      const optionsRes = await fetch("/api/webauthn/authenticate/options", {
        method: "POST",
      });
      const optionsData = (await optionsRes.json()) as
        | PublicKeyCredentialRequestOptionsJSON
        | { error?: string };

      if (!optionsRes.ok || "error" in optionsData) {
        setError(
          ("error" in optionsData && optionsData.error) ||
            "No se pudo iniciar la verificación con Face ID.",
        );
        return;
      }

      const authResponse = await startAuthentication({
        optionsJSON: optionsData as PublicKeyCredentialRequestOptionsJSON,
      });

      const verifyRes = await fetch("/api/webauthn/authenticate/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ response: authResponse }),
      });

      const verifyData = (await verifyRes.json()) as {
        ok?: boolean;
        error?: string;
      };

      if (!verifyRes.ok || !verifyData.ok) {
        setError(
          verifyData.error ?? "Verificación con Face ID rechazada. Reintentá.",
        );
        return;
      }

      router.replace("/chat");
      router.refresh();
    } catch (err) {
      if (err instanceof Error && err.name === "NotAllowedError") {
        setError("Cancelaste la verificación biométrica. Tocá para reintentar.");
      } else {
        setError("No se pudo completar Face ID en este dispositivo.");
      }
    } finally {
      setIsVerifying(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-5 pt-[calc(env(safe-area-inset-top)+2rem)] pb-[max(2rem,env(safe-area-inset-bottom))]">
      <div className="space-y-6 text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl border border-sky-500/30 bg-sky-500/10 text-sky-400">
          <ScanFace className="h-8 w-8" aria-hidden="true" />
        </div>

        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-50">
            Verificación en dos pasos
          </h1>
          <p className="text-sm text-zinc-400">
            Hola <span className="font-medium text-zinc-200">{displayName}</span>
            . Confirmá tu identidad con Face ID para ingresar a tus chats.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-left text-sm text-rose-300"
          >
            {error}
          </div>
        )}

        <button
          type="button"
          onClick={handleVerify}
          disabled={isVerifying}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 text-sm font-semibold text-zinc-950 transition-colors hover:bg-sky-400 active:bg-sky-600 disabled:opacity-60"
        >
          {isVerifying ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Verificando...
            </>
          ) : (
            <>
              <ScanFace className="h-4 w-4" aria-hidden="true" />
              Verificar con Face ID
            </>
          )}
        </button>

        <form action={logoutAction} className="pt-2">
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-zinc-200"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Cerrar sesión y usar otra cuenta
          </button>
        </form>
      </div>
    </main>
  );
}
