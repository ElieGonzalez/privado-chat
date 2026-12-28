import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Shield } from "lucide-react";
import { requireOwner } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import {
  InviteManager,
  type InviteCodeItem,
} from "@/components/admin/invite-manager";

export const metadata: Metadata = {
  title: "Panel de invitaciones",
};

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const { profile } = await requireOwner();
  const supabase = await createClient();

  const { data } = await supabase
    .from("invite_codes")
    .select(
      "code, is_used, created_at, used_at, used_by_profile:profiles!invite_codes_used_by_fkey(display_name, username)",
    )
    .order("created_at", { ascending: false });

  const invites: InviteCodeItem[] = (data ?? []).map((row) => {
    const usedProfile = Array.isArray(row.used_by_profile)
      ? (row.used_by_profile[0] ?? null)
      : row.used_by_profile;

    return {
      code: row.code,
      is_used: row.is_used,
      created_at: row.created_at,
      used_at: row.used_at,
      used_by_profile: usedProfile,
    };
  });

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 pt-[calc(env(safe-area-inset-top)+0.875rem)] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <header className="relative z-30 mb-6 flex items-center justify-between gap-3 border-b border-zinc-800/80 pb-4">
        <div className="flex items-center gap-3">
          <Link
            href="/chat"
            aria-label="Volver a chats"
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900/80 text-zinc-200 hover:bg-zinc-800"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </Link>
          <div>
            <div className="flex items-center gap-1.5">
              <Shield className="h-4 w-4 text-sky-400" aria-hidden="true" />
              <h1 className="text-lg font-semibold text-zinc-50">
                Panel del Owner
              </h1>
            </div>
            <p className="text-xs text-zinc-400">
              {profile.display_name} (@{profile.username})
            </p>
          </div>
        </div>
      </header>

      <InviteManager invites={invites} />
    </main>
  );
}
