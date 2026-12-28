import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Tables } from "@/lib/supabase/database.types";

export interface AuthenticatedContext {
  userId: string;
  email: string | null;
  profile: Tables<"profiles">;
}

export const getCurrentUserAndProfile = cache(
  async (): Promise<AuthenticatedContext | null> => {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return null;
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError || !profile) {
      return null;
    }

    return {
      userId: user.id,
      email: user.email ?? null,
      profile,
    };
  },
);

export async function requireAuth(): Promise<AuthenticatedContext> {
  const ctx = await getCurrentUserAndProfile();
  if (!ctx) {
    redirect("/login");
  }
  return ctx;
}

export async function requireOwner(): Promise<AuthenticatedContext> {
  const ctx = await requireAuth();
  if (ctx.profile.role !== "owner") {
    redirect("/chat");
  }
  return ctx;
}
