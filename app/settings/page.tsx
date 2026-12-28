import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Settings } from "lucide-react";
import { requireAuth } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import {
  AccountSettings,
  type PasskeyItem,
} from "@/components/settings/account-settings";
import type { EncryptedKeyBackup } from "@/lib/e2ee/crypto";

export const metadata: Metadata = {
  title: "Cuenta y seguridad",
};

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const { userId, email, profile } = await requireAuth();
  const supabase = await createClient();

  const { data: passkeysData } = await supabase
    .from("user_passkeys")
    .select("id, device_name, created_at, last_used_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  const passkeys: PasskeyItem[] = passkeysData ?? [];
  const serverBackup =
    profile.e2ee_encrypted_backup &&
    typeof profile.e2ee_encrypted_backup === "object"
      ? (profile.e2ee_encrypted_backup as unknown as EncryptedKeyBackup)
      : null;

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 pt-[calc(env(safe-area-inset-top)+0.875rem)] pb-[max(2rem,env(safe-area-inset-bottom))]">
      <header className="relative z-30 mb-6 flex items-center gap-3 border-b border-zinc-800/80 pb-4">
        <Link
          href="/chat"
          aria-label="Volver a chats"
          className="flex h-11 w-11 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900/80 text-zinc-200 hover:bg-zinc-800"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        </Link>
        <div>
          <div className="flex items-center gap-1.5">
            <Settings className="h-4 w-4 text-sky-400" aria-hidden="true" />
            <h1 className="text-lg font-semibold text-zinc-50">
              Cuenta y seguridad
            </h1>
          </div>
          <p className="text-xs text-zinc-400">
            {profile.display_name} (@{profile.username})
          </p>
        </div>
      </header>

      <AccountSettings
        userId={userId}
        email={email ?? ""}
        passkeys={passkeys}
        serverPublicKey={profile.e2ee_public_key}
        serverBackup={serverBackup}
      />
    </main>
  );
}
