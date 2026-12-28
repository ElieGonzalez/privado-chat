"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { startRegistration } from "@simplewebauthn/browser";
import type { PublicKeyCredentialCreationOptionsJSON } from "@simplewebauthn/browser";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  ScanFace,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import {
  changePasswordAction,
  removePasskeyAction,
  type ChangePasswordState,
} from "@/app/actions/account";
import {
  saveE2eeBackupAction,
  saveE2eePublicKeyAction,
} from "@/app/actions/e2ee";
import {
  createEncryptedIdentityBackup,
  generateIdentityKeyPair,
  loadLocalIdentity,
  restoreEncryptedIdentityBackup,
  type EncryptedKeyBackup,
} from "@/lib/e2ee/crypto";

export interface PasskeyItem {
  id: string;
  device_name: string;
  created_at: string;
  last_used_at: string | null;
}

interface AccountSettingsProps {
  userId: string;
  email: string;
  passkeys: PasskeyItem[];
  serverPublicKey: string | null;
  serverBackup: EncryptedKeyBackup | null;
}

const initialPasswordState: ChangePasswordState = { error: null };

function formatDate(iso: string | null): string {
  if (!iso) return "";
  return new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(iso));
}

export function AccountSettings({
  userId,
  email,
  passkeys,
  serverPublicKey,
  serverBackup,
}: AccountSettingsProps) {
  const router = useRouter();

  // Passkey / Face ID state
  const [isRegisteringPasskey, setIsRegisteringPasskey] = useState(false);
  const [removingPasskeyId, setRemovingPasskeyId] = useState<string | null>(
    null,
  );
  const [passkeyMessage, setPasskeyMessage] = useState<string | null>(null);
  const [passkeyError, setPasskeyError] = useState<string | null>(null);

  // E2EE local state
  const [e2eeState, setE2eeState] = useState<
    "checking" | "ready" | "needs-restore" | "missing"
  >("checking");
  const [pinInput, setPinInput] = useState("");
  const [isE2eeBusy, setIsE2eeBusy] = useState(false);
  const [e2eeMessage, setE2eeMessage] = useState<string | null>(null);
  const [e2eeError, setE2eeError] = useState<string | null>(null);

  // Password state
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [passwordState, passwordFormAction, isSavingPassword] = useActionState(
    changePasswordAction,
    initialPasswordState,
  );

  useEffect(() => {
    let active = true;
    async function checkLocalKey() {
      try {
        const local = await loadLocalIdentity(userId);
        if (!active) return;
        if (local) {
          setE2eeState("ready");
        } else if (serverBackup) {
          setE2eeState("needs-restore");
        } else {
          setE2eeState("missing");
        }
      } catch {
        if (active) setE2eeState("missing");
      }
    }
    void checkLocalKey();
    return () => {
      active = false;
    };
  }, [userId, serverBackup]);

  async function handleRegisterFaceId() {
    if (isRegisteringPasskey) return;
    setIsRegisteringPasskey(true);
    setPasskeyError(null);
    setPasskeyMessage(null);

    try {
      const optionsRes = await fetch("/api/webauthn/register/options", {
        method: "POST",
      });
      const optionsData = (await optionsRes.json()) as
        | PublicKeyCredentialCreationOptionsJSON
        | { error?: string };

      if (!optionsRes.ok || "error" in optionsData) {
        setPasskeyError(
          ("error" in optionsData && optionsData.error) ||
            "No se pudo iniciar el registro de Face ID.",
        );
        return;
      }

      const registration = await startRegistration({
        optionsJSON: optionsData as PublicKeyCredentialCreationOptionsJSON,
      });

      const verifyRes = await fetch("/api/webauthn/register/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ response: registration }),
      });
      const verifyData = (await verifyRes.json()) as {
        ok?: boolean;
        deviceName?: string;
        error?: string;
      };

      if (!verifyRes.ok || !verifyData.ok) {
        setPasskeyError(
          verifyData.error ?? "No se pudo verificar Face ID.",
        );
        return;
      }

      setPasskeyMessage(
        `Face ID activado en "${verifyData.deviceName ?? "este dispositivo"}".`,
      );
      router.refresh();
    } catch (err) {
      if (err instanceof Error && err.name === "NotAllowedError") {
        setPasskeyError("Registro cancelado por el usuario.");
      } else {
        setPasskeyError(
          "Tu navegador o dispositivo no soporta Face ID / Passkeys en este contexto.",
        );
      }
    } finally {
      setIsRegisteringPasskey(false);
    }
  }

  async function handleRemovePasskey(id: string) {
    setRemovingPasskeyId(id);
    setPasskeyError(null);
    setPasskeyMessage(null);
    const res = await removePasskeyAction(id);
    setRemovingPasskeyId(null);
    if (!res.ok) {
      setPasskeyError(res.error ?? "No se pudo eliminar la credencial.");
      return;
    }
    setPasskeyMessage("Credencial eliminada.");
    router.refresh();
  }

  async function handleSaveE2eeBackup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pinInput.trim().length < 6) {
      setE2eeError("Usá un PIN o clave de al menos 6 caracteres.");
      return;
    }
    setIsE2eeBusy(true);
    setE2eeError(null);
    setE2eeMessage(null);

    try {
      let local = await loadLocalIdentity(userId);
      if (!local) {
        local = await generateIdentityKeyPair(userId);
      }
      const backup = await createEncryptedIdentityBackup(local, pinInput.trim());
      const res = await saveE2eeBackupAction(
        backup,
        JSON.stringify(local.publicJwk),
      );
      if (!res.ok) {
        setE2eeError(res.error ?? "No se pudo guardar el respaldo.");
        return;
      }
      setE2eeState("ready");
      setPinInput("");
      setE2eeMessage(
        "Respaldo cifrado guardado. Podrás restaurar tus chats en otro dispositivo con este PIN.",
      );
      router.refresh();
    } catch {
      setE2eeError("Error al cifrar tu respaldo local.");
    } finally {
      setIsE2eeBusy(false);
    }
  }

  async function handleRestoreE2eeBackup(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    if (!serverBackup || pinInput.trim().length < 6) {
      setE2eeError("Ingresá tu PIN de respaldo.");
      return;
    }
    setIsE2eeBusy(true);
    setE2eeError(null);
    setE2eeMessage(null);

    try {
      await restoreEncryptedIdentityBackup(userId, serverBackup, pinInput.trim());
      setE2eeState("ready");
      setPinInput("");
      setE2eeMessage("Llave privada restaurada en este dispositivo.");
      router.refresh();
    } catch {
      setE2eeError("PIN incorrecto. No se pudo descifrar tu llave.");
    } finally {
      setIsE2eeBusy(false);
    }
  }

  async function handleGenerateE2eeKeys() {
    setIsE2eeBusy(true);
    setE2eeError(null);
    setE2eeMessage(null);
    try {
      const record = await generateIdentityKeyPair(userId);
      const res = await saveE2eePublicKeyAction(
        JSON.stringify(record.publicJwk),
      );
      if (!res.ok) {
        setE2eeError(res.error ?? "No se pudo activar el cifrado.");
        return;
      }
      setE2eeState("ready");
      setE2eeMessage("Cifrado de extremo a extremo activado en este dispositivo.");
      router.refresh();
    } catch {
      setE2eeError("Error al generar las claves E2EE.");
    } finally {
      setIsE2eeBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* 1. Face ID / WebAuthn 2FA */}
      <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-4 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
              <ScanFace className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                2FA con Face ID (Passkey)
              </h2>
              <p className="text-xs text-zinc-400">
                Pide Face ID del iPhone como segundo factor al iniciar sesión.
              </p>
            </div>
          </div>
          <span
            className={
              passkeys.length > 0
                ? "shrink-0 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300"
                : "shrink-0 rounded-full border border-zinc-700 bg-zinc-800 px-2.5 py-0.5 text-[11px] font-medium text-zinc-400"
            }
          >
            {passkeys.length > 0 ? "Activo" : "Inactivo"}
          </span>
        </div>

        {passkeyMessage && (
          <div
            role="status"
            className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-300"
          >
            {passkeyMessage}
          </div>
        )}

        {passkeyError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300"
          >
            {passkeyError}
          </div>
        )}

        {passkeys.length > 0 && (
          <ul className="space-y-2">
            {passkeys.map((pk) => (
              <li
                key={pk.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/70 px-3 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-zinc-100">
                    {pk.device_name}
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    Agregado {formatDate(pk.created_at)}
                    {pk.last_used_at
                      ? ` · Último uso ${formatDate(pk.last_used_at)}`
                      : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemovePasskey(pk.id)}
                  disabled={removingPasskeyId === pk.id}
                  aria-label={`Eliminar ${pk.device_name}`}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-900 hover:text-rose-400 disabled:opacity-50"
                >
                  {removingPasskeyId === pk.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}

        <button
          type="button"
          onClick={handleRegisterFaceId}
          disabled={isRegisteringPasskey}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 text-xs font-semibold text-zinc-950 transition-colors hover:bg-sky-400 disabled:opacity-60"
        >
          {isRegisteringPasskey ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Esperando Face ID...
            </>
          ) : (
            <>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {passkeys.length > 0
                ? "Agregar otro dispositivo Face ID"
                : "Activar 2FA con Face ID"}
            </>
          )}
        </button>
      </section>

      {/* 2. End-to-End Encryption (E2EE) */}
      <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-4 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                Cifrado de extremo a extremo
              </h2>
              <p className="text-xs text-zinc-400">
                ECDH P-256 + AES-GCM 256. Tu llave privada vive solo en tu
                dispositivo.
              </p>
            </div>
          </div>
          <span
            className={
              e2eeState === "ready"
                ? "shrink-0 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300"
                : "shrink-0 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-300"
            }
          >
            {e2eeState === "ready"
              ? "Activo"
              : e2eeState === "needs-restore"
                ? "Restaurar"
                : "Pendiente"}
          </span>
        </div>

        {e2eeMessage && (
          <div
            role="status"
            className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-300"
          >
            {e2eeMessage}
          </div>
        )}

        {e2eeError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300"
          >
            {e2eeError}
          </div>
        )}

        {e2eeState === "needs-restore" && serverBackup ? (
          <form onSubmit={handleRestoreE2eeBackup} className="space-y-3">
            <p className="text-xs text-zinc-300">
              Detectamos tu respaldo cifrado. Ingresá tu PIN para descifrar tus
              mensajes en este dispositivo:
            </p>
            <input
              type="password"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="PIN de respaldo (mín. 6 caracteres)"
              minLength={6}
              required
              className="h-11 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 text-base text-zinc-50 placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={isE2eeBusy}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-60"
            >
              {isE2eeBusy ? "Descifrando..." : "Restaurar llave en este dispositivo"}
            </button>
          </form>
        ) : e2eeState === "missing" ? (
          <button
            type="button"
            onClick={handleGenerateE2eeKeys}
            disabled={isE2eeBusy}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-60"
          >
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            {serverPublicKey
              ? "Generar nueva llave en este dispositivo"
              : "Activar cifrado en este dispositivo"}
          </button>
        ) : e2eeState === "ready" ? (
          <form onSubmit={handleSaveE2eeBackup} className="space-y-2.5">
            <label
              htmlFor="e2ee-pin"
              className="block text-xs text-zinc-300"
            >
              {serverBackup
                ? "Respaldo cifrado activo. Podés actualizar tu PIN de recuperación:"
                : "Recomendado: creá un PIN de respaldo cifrado para no perder tus mensajes si cambiás de iPhone:"}
            </label>
            <div className="flex gap-2">
              <input
                id="e2ee-pin"
                type="password"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="PIN de 6+ caracteres"
                minLength={6}
                required
                className="h-11 flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 text-base text-zinc-50 placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={isE2eeBusy || pinInput.trim().length < 6}
                className="h-11 shrink-0 rounded-xl border border-zinc-700 bg-zinc-800 px-4 text-xs font-semibold text-zinc-100 hover:bg-zinc-700 disabled:opacity-50"
              >
                {isE2eeBusy ? "..." : "Guardar"}
              </button>
            </div>
          </form>
        ) : null}
      </section>

      {/* 3. Change Password */}
      <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-4 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-800 text-zinc-200">
            <KeyRound className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              Cambiar contraseña
            </h2>
            <p className="text-xs text-zinc-400">{email}</p>
          </div>
        </div>

        {passwordState.ok && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-300"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            Tu contraseña se actualizó correctamente.
          </div>
        )}

        {passwordState.error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300"
          >
            {passwordState.error}
          </div>
        )}

        <form action={passwordFormAction} className="space-y-3.5">
          <input
            type="email"
            name="username-hint"
            value={email}
            readOnly
            autoComplete="username"
            className="hidden"
            tabIndex={-1}
            aria-hidden="true"
          />

          <div className="space-y-1.5">
            <label
              htmlFor="currentPassword"
              className="block text-xs font-medium text-zinc-300"
            >
              Contraseña actual
            </label>
            <div className="relative">
              <input
                id="currentPassword"
                name="currentPassword"
                type={showCurrentPassword ? "text" : "password"}
                autoComplete="current-password"
                enterKeyHint="next"
                required
                placeholder="••••••••"
                className="h-11 w-full rounded-xl border border-zinc-800 bg-zinc-950 pl-3.5 pr-11 text-base text-zinc-50 placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowCurrentPassword((prev) => !prev)}
                aria-label={
                  showCurrentPassword
                    ? "Ocultar contraseña actual"
                    : "Mostrar contraseña actual"
                }
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-zinc-400 hover:text-zinc-200"
              >
                {showCurrentPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="newPassword"
              className="block text-xs font-medium text-zinc-300"
            >
              Nueva contraseña (mínimo 8 caracteres)
            </label>
            <div className="relative">
              <input
                id="newPassword"
                name="newPassword"
                type={showNewPassword ? "text" : "password"}
                autoComplete="new-password"
                enterKeyHint="done"
                required
                minLength={8}
                maxLength={128}
                placeholder="Nueva contraseña segura"
                className="h-11 w-full rounded-xl border border-zinc-800 bg-zinc-950 pl-3.5 pr-11 text-base text-zinc-50 placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowNewPassword((prev) => !prev)}
                aria-label={
                  showNewPassword
                    ? "Ocultar nueva contraseña"
                    : "Mostrar nueva contraseña"
                }
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-zinc-400 hover:text-zinc-200"
              >
                {showNewPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSavingPassword}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-100 px-4 text-xs font-semibold text-zinc-950 transition-colors hover:bg-white disabled:opacity-60"
          >
            {isSavingPassword ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Actualizando...
              </>
            ) : (
              "Actualizar contraseña"
            )}
          </button>
        </form>
      </section>
    </div>
  );
}
