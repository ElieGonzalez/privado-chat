"use client";

import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
} from "lucide-react";
import {
  registerWithInvite,
  validateInviteCodeAction,
  type AuthActionState,
} from "@/app/actions/auth";

const initialRegisterState: AuthActionState = { error: null };

interface OnboardingFlowProps {
  initialCode?: string;
}

export function OnboardingFlow({ initialCode = "" }: OnboardingFlowProps) {
  const [step, setStep] = useState<"code" | "register">("code");
  const [codeInput, setCodeInput] = useState(initialCode.toUpperCase());
  const [verifiedCode, setVerifiedCode] = useState<string>("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [isValidating, startValidation] = useTransition();

  const [showPassword, setShowPassword] = useState(false);
  const [registerState, registerFormAction, isRegistering] = useActionState(
    registerWithInvite,
    initialRegisterState,
  );

  function handleValidateCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCodeError(null);

    startValidation(async () => {
      const result = await validateInviteCodeAction(codeInput);
      if (!result.ok || !result.code) {
        setCodeError(result.error ?? "Código inválido.");
        return;
      }
      setVerifiedCode(result.code);
      setCodeInput(result.code);
      setStep("register");
    });
  }

  function handleChangeCode() {
    setStep("code");
    setCodeError(null);
  }

  return (
    <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
      <div className="space-y-6">
        <header className="space-y-3">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-900/90 text-sky-400">
            <KeyRound className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <p className="text-xs font-medium uppercase tracking-wider text-sky-400">
              {step === "code" ? "Paso 1 de 2 · Invitación" : "Paso 2 de 2 · Tu cuenta"}
            </p>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-50">
              {step === "code" ? "Ingresá tu código" : "Creá tu perfil"}
            </h1>
            <p className="text-sm text-zinc-400">
              {step === "code"
                ? "El acceso a Privado es cerrado. Necesitás un código de un solo uso."
                : "Completá tus datos para activar tu acceso privado."}
            </p>
          </div>
        </header>

        {step === "code" ? (
          <form onSubmit={handleValidateCode} className="space-y-4">
            {codeError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300"
              >
                {codeError}
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="invite-code"
                className="block text-xs font-medium text-zinc-300"
              >
                Código de invitación
              </label>
              <input
                id="invite-code"
                name="invite-code"
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                autoComplete="off"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="next"
                required
                placeholder="ABCD-2345"
                className="h-12 w-full rounded-xl border border-zinc-800 bg-zinc-900/80 px-3.5 font-mono text-base tracking-widest text-zinc-50 uppercase placeholder:text-zinc-600 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              />
            </div>

            <button
              type="submit"
              disabled={isValidating || codeInput.trim().length < 4}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 text-sm font-semibold text-zinc-950 transition-colors hover:bg-sky-400 active:bg-sky-600 disabled:opacity-60"
            >
              {isValidating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Validando código...
                </>
              ) : (
                "Validar código"
              )}
            </button>
          </form>
        ) : (
          <form action={registerFormAction} className="space-y-4">
            <input type="hidden" name="code" value={verifiedCode} />

            <div className="flex items-center justify-between rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2.5">
              <div className="flex items-center gap-2 text-sm text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="font-mono font-medium tracking-wider">
                  {verifiedCode}
                </span>
              </div>
              <button
                type="button"
                onClick={handleChangeCode}
                className="inline-flex items-center gap-1 text-xs font-medium text-zinc-300 hover:text-zinc-100"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Cambiar
              </button>
            </div>

            {registerState.error && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300"
              >
                {registerState.error}
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="displayName"
                className="block text-xs font-medium text-zinc-300"
              >
                Nombre visible
              </label>
              <input
                id="displayName"
                name="displayName"
                type="text"
                autoComplete="name"
                enterKeyHint="next"
                required
                minLength={2}
                maxLength={50}
                placeholder="Ej: Ana García"
                className="h-12 w-full rounded-xl border border-zinc-800 bg-zinc-900/80 px-3.5 text-base text-zinc-50 placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              />
              {registerState.fieldErrors?.displayName && (
                <p className="text-xs text-rose-400">
                  {registerState.fieldErrors.displayName}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="username"
                className="block text-xs font-medium text-zinc-300"
              >
                Usuario
              </label>
              <div className="relative">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-base text-zinc-500"
                >
                  @
                </span>
                <input
                  id="username"
                  name="username"
                  type="text"
                  autoComplete="nickname"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="next"
                  required
                  minLength={3}
                  maxLength={24}
                  placeholder="anagarcia"
                  className="h-12 w-full rounded-xl border border-zinc-800 bg-zinc-900/80 pl-8 pr-3.5 text-base text-zinc-50 placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                />
              </div>
              {registerState.fieldErrors?.username && (
                <p className="text-xs text-rose-400">
                  {registerState.fieldErrors.username}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="email"
                className="block text-xs font-medium text-zinc-300"
              >
                Correo electrónico
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="username"
                spellCheck={false}
                enterKeyHint="next"
                required
                placeholder="nombre@ejemplo.com"
                className="h-12 w-full rounded-xl border border-zinc-800 bg-zinc-900/80 px-3.5 text-base text-zinc-50 placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              />
              {registerState.fieldErrors?.email && (
                <p className="text-xs text-rose-400">
                  {registerState.fieldErrors.email}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="password"
                className="block text-xs font-medium text-zinc-300"
              >
                Contraseña (mínimo 8 caracteres)
              </label>
              <div className="relative">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  enterKeyHint="done"
                  required
                  minLength={8}
                  maxLength={128}
                  placeholder="Creá una contraseña segura"
                  className="h-12 w-full rounded-xl border border-zinc-800 bg-zinc-900/80 pl-3.5 pr-12 text-base text-zinc-50 placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={
                    showPassword ? "Ocultar contraseña" : "Mostrar contraseña"
                  }
                  aria-pressed={showPassword}
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-zinc-400 transition-colors hover:text-zinc-200"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              {registerState.fieldErrors?.password && (
                <p className="text-xs text-rose-400">
                  {registerState.fieldErrors.password}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={isRegistering}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 text-sm font-semibold text-zinc-950 transition-colors hover:bg-sky-400 active:bg-sky-600 disabled:opacity-60"
            >
              {isRegistering ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Creando cuenta...
                </>
              ) : (
                "Crear cuenta"
              )}
            </button>
          </form>
        )}

        <div className="border-t border-zinc-800/80 pt-5 text-center">
          <p className="text-sm text-zinc-400">
            ¿Ya tenés cuenta?{" "}
            <Link
              href="/login"
              className="font-medium text-sky-400 underline-offset-4 hover:text-sky-300 hover:underline"
            >
              Iniciar sesión
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
