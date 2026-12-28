"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Bell, BellOff, Loader2 } from "lucide-react";
import { savePushSubscriptionAction } from "@/app/actions/push";

type NavigatorWithStandalone = Navigator & {
  standalone?: boolean;
};

function isInstalledPwa(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as NavigatorWithStandalone).standalone === true
  );
}

function isPushSupported(): boolean {
  if (typeof window === "undefined") return false;
  return (
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

function subscribeDisplayMode(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const media = window.matchMedia("(display-mode: standalone)");
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

function getEligibleSnapshot(): boolean {
  return (
    isInstalledPwa() &&
    isPushSupported() &&
    Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY)
  );
}

function getServerSnapshot(): boolean {
  return false;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding)
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

type PushUiStatus = "loading" | "idle" | "subscribed" | "denied";

export function PushNotificationBanner() {
  const isEligible = useSyncExternalStore(
    subscribeDisplayMode,
    getEligibleSnapshot,
    getServerSnapshot,
  );

  const [status, setStatus] = useState<PushUiStatus>("loading");
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isEligible) return;
    let active = true;

    async function syncSubscriptionState() {
      try {
        const registration = await navigator.serviceWorker.register("/sw.js", {
          scope: "/",
          updateViaCache: "none",
        });

        if (!active) return;

        if (Notification.permission === "denied") {
          setStatus("denied");
          return;
        }

        const existing = await registration.pushManager.getSubscription();
        if (!active) return;

        if (existing) {
          const json = existing.toJSON();
          if (json.endpoint && json.keys?.p256dh && json.keys?.auth) {
            // Silently keep backend in sync (e.g., if user switched accounts on this device)
            await savePushSubscriptionAction({
              endpoint: json.endpoint,
              p256dh: json.keys.p256dh,
              auth: json.keys.auth,
            });
          }
          if (active) setStatus("subscribed");
        } else {
          setStatus("idle");
        }
      } catch {
        if (active) setStatus("idle");
      }
    }

    void syncSubscriptionState();

    return () => {
      active = false;
    };
  }, [isEligible]);

  if (!isEligible || status === "loading" || status === "subscribed") {
    return null;
  }

  async function handleEnablePush() {
    const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!vapidPublicKey || isBusy) return;

    setIsBusy(true);
    setError(null);

    try {
      // Must be called directly inside click handler for iOS Safari
      const permission = await Notification.requestPermission();
      if (permission === "denied") {
        setStatus("denied");
        return;
      }
      if (permission !== "granted") {
        setStatus("idle");
        return;
      }

      const registration = await navigator.serviceWorker.register("/sw.js", {
        scope: "/",
        updateViaCache: "none",
      });
      await navigator.serviceWorker.ready;

      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        });
      }

      const json = subscription.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        setError("El navegador no devolvió claves de notificación válidas.");
        return;
      }

      const result = await savePushSubscriptionAction({
        endpoint: json.endpoint,
        p256dh: json.keys.p256dh,
        auth: json.keys.auth,
      });

      if (!result.ok) {
        setError(result.error ?? "No se pudieron activar las notificaciones.");
        return;
      }

      setStatus("subscribed");
    } catch {
      setError("No se pudieron activar las notificaciones en este dispositivo.");
    } finally {
      setIsBusy(false);
    }
  }

  if (status === "denied") {
    return (
      <div className="mx-3 mt-2 flex items-center gap-2.5 rounded-xl border border-zinc-800 bg-zinc-900/70 px-3.5 py-2.5 text-xs text-zinc-400">
        <BellOff className="h-4 w-4 shrink-0 text-zinc-500" aria-hidden="true" />
        <span>
          Notificaciones bloqueadas. Habilitalas en{" "}
          <strong className="font-medium text-zinc-200">
            Ajustes → Notificaciones → Privado
          </strong>
          .
        </span>
      </div>
    );
  }

  return (
    <div className="mx-3 mt-2 space-y-1.5">
      <button
        type="button"
        onClick={handleEnablePush}
        disabled={isBusy}
        className="flex w-full items-center justify-between gap-3 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3.5 py-2.5 text-left transition-colors hover:bg-sky-500/15 active:bg-sky-500/20 disabled:opacity-60"
      >
        <span className="flex items-center gap-2.5">
          <Bell className="h-4 w-4 shrink-0 text-sky-400" aria-hidden="true" />
          <span className="text-xs font-medium text-sky-100">
            Activar notificaciones push para nuevos mensajes
          </span>
        </span>
        {isBusy ? (
          <Loader2
            className="h-4 w-4 shrink-0 animate-spin text-sky-400"
            aria-hidden="true"
          />
        ) : (
          <span className="shrink-0 rounded-lg bg-sky-500 px-2.5 py-1 text-[11px] font-semibold text-zinc-950">
            Activar
          </span>
        )}
      </button>

      {error && (
        <p role="alert" className="px-1 text-xs text-rose-400">
          {error}
        </p>
      )}
    </div>
  );
}
