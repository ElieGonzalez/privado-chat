"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Eye, EyeOff, Loader2, Lock } from "lucide-react";
import { loginAction, type AuthActionState } from "@/app/actions/auth";

const initialState: AuthActionState = { error: null };

interface LoginFormProps {
  nextPath?: string;
  registeredNotice?: boolean;
}

export function LoginForm({ nextPath, registeredNotice }: LoginFormProps) {
  const [state, formAction, isPending] = useActionState(
    loginAction,
    initialState,
  );
  const [showPassword, setShowPassword] = useState(false);

  return (
    <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
      <div className="space-y-6">
        <header className="space-y-3">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-900/90 text-sky-400">
            <Lock className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-50">
              Privado
            </h1>
            <p className="text-sm text-zinc-400">
              Iniciá sesión con tu cuenta para acceder a tus chats.
            </p>
          </div>
        </header>

        {registeredNotice && (
          <div
            role="status"
            className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300"
          >
            Tu cuenta se creó correctamente. Ahora podés iniciar sesión.
          </div>
        )}

        {state.error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300"
          >
            {state.error}
          </div>
        )}

        <form action={formAction} className="space-y-4">
          {nextPath && <input type="hidden" name="next" value={nextPath} />}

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
            {state.fieldErrors?.email && (
              <p className="text-xs text-rose-400">{state.fieldErrors.email}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="password"
              className="block text-xs font-medium text-zinc-300"
            >
              Contraseña
            </label>
            <div className="relative">
              <input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                enterKeyHint="done"
                required
                placeholder="••••••••"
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
            {state.fieldErrors?.password && (
              <p className="text-xs text-rose-400">
                {state.fieldErrors.password}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 text-sm font-semibold text-zinc-950 transition-colors hover:bg-sky-400 active:bg-sky-600 disabled:opacity-60"
          >
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Ingresando...
              </>
            ) : (
              "Iniciar sesión"
            )}
          </button>
        </form>

        <div className="border-t border-zinc-800/80 pt-5 text-center">
          <p className="text-sm text-zinc-400">
            ¿Tenés un código de invitación?{" "}
            <Link
              href="/onboarding"
              className="font-medium text-sky-400 underline-offset-4 hover:text-sky-300 hover:underline"
            >
              Activar cuenta
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
