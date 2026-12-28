"use client";

import { useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { PlusSquare, Share, X } from "lucide-react";

const DISMISS_STORAGE_KEY = "privado-ios-install-dismissed-at";
const DISMISS_EVENT = "privado-install-prompt-change";
const DISMISS_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

type NavigatorWithStandalone = Navigator & {
  standalone?: boolean;
};

function isStandaloneMode(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as NavigatorWithStandalone).standalone === true
  );
}

function isIosSafari(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent;
  const isIosDevice =
    /iPhone|iPad|iPod/i.test(ua) ||
    (window.navigator.platform === "MacIntel" &&
      window.navigator.maxTouchPoints > 1);

  if (!isIosDevice) return false;

  // True iOS Safari (excludes Chrome/Firefox/Edge/Opera iOS wrappers)
  const isWebKit = /WebKit/i.test(ua);
  const isOtherIosBrowser = /CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
  return isWebKit && !isOtherIosBrowser;
}

function isDismissedRecently(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(DISMISS_STORAGE_KEY);
    if (!raw) return false;
    const timestamp = Number(raw);
    if (!Number.isFinite(timestamp)) return false;
    return Date.now() - timestamp < DISMISS_TTL_MS;
  } catch {
    return false;
  }
}

function subscribe(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const media = window.matchMedia("(display-mode: standalone)");
  media.addEventListener("change", callback);
  window.addEventListener(DISMISS_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    media.removeEventListener("change", callback);
    window.removeEventListener(DISMISS_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

function getClientSnapshot(): boolean {
  return isIosSafari() && !isStandaloneMode() && !isDismissedRecently();
}

function getServerSnapshot(): boolean {
  return false;
}

export function InstallPrompt() {
  const shouldShow = useSyncExternalStore(
    subscribe,
    getClientSnapshot,
    getServerSnapshot,
  );
  const pathname = usePathname();

  if (!shouldShow) {
    return null;
  }

  const isInsideChatRoom = pathname.startsWith("/chat/") && pathname.length > 6;

  function handleDismiss() {
    try {
      window.localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now()));
      window.dispatchEvent(new Event(DISMISS_EVENT));
    } catch {
      // Ignore storage errors in restricted private browsing modes
    }
  }

  return (
    <aside
      aria-label="Instalar aplicación en iPhone"
      className={`fixed inset-x-0 z-40 mx-auto w-full max-w-md px-4 ${
        isInsideChatRoom
          ? "top-[calc(env(safe-area-inset-top)+4.25rem)]"
          : "bottom-[max(1rem,env(safe-area-inset-bottom))]"
      }`}
    >
      <div className="flex items-start gap-3 rounded-2xl border border-sky-500/30 bg-zinc-900/95 p-3.5 shadow-2xl backdrop-blur-md">
        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
          <Share className="h-4 w-4" aria-hidden="true" />
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-xs font-semibold text-zinc-100">
            Instalá Privado en tu iPhone
          </p>
          <p className="text-xs leading-relaxed text-zinc-300">
            Tocá{" "}
            <span className="inline-flex items-center gap-0.5 font-medium text-sky-300">
              Compartir
              <Share className="inline h-3 w-3" aria-hidden="true" />
            </span>{" "}
            y luego{" "}
            <span className="inline-flex items-center gap-0.5 font-medium text-sky-300">
              &ldquo;Agregar a pantalla de inicio&rdquo;
              <PlusSquare className="inline h-3 w-3" aria-hidden="true" />
            </span>{" "}
            para recibir notificaciones.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Cerrar aviso de instalación"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}
