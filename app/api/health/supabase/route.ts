import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/database.types";

const REQUIRED_TABLES = [
  "profiles",
  "invite_codes",
  "conversations",
  "conversation_members",
  "messages",
  "push_subscriptions",
] as const satisfies readonly (keyof Database["public"]["Tables"])[];

export async function GET() {
  const envStatus = {
    NEXT_PUBLIC_SUPABASE_URL: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL),
    NEXT_PUBLIC_SUPABASE_ANON_KEY: Boolean(
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    ),
    SUPABASE_SERVICE_ROLE_KEY: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
  };

  const envReady = Object.values(envStatus).every(Boolean);

  if (!envReady) {
    return NextResponse.json(
      {
        ok: false,
        stage: "env_missing",
        env: envStatus,
        tables: null,
        message:
          "Configurá .env.local con las variables de Supabase antes de verificar la conexión.",
      },
      { status: 503 },
    );
  }

  try {
    const admin = createAdminClient();
    const checks = await Promise.all(
      REQUIRED_TABLES.map(async (table) => {
        const { error } = await admin
          .from(table)
          .select("*", { head: true, count: "exact" });
        return [table, { ok: !error, error: error?.message ?? null }] as const;
      }),
    );

    const tables = Object.fromEntries(checks);
    const allTablesReady = checks.every(([, status]) => status.ok);

    return NextResponse.json(
      {
        ok: allTablesReady,
        stage: allTablesReady ? "ready" : "schema_incomplete",
        env: envStatus,
        tables,
      },
      { status: allTablesReady ? 200 : 503 },
    );
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        stage: "connection_error",
        env: envStatus,
        tables: null,
        message:
          err instanceof Error
            ? err.message
            : "Error inesperado al conectar con Supabase.",
      },
      { status: 503 },
    );
  }
}
