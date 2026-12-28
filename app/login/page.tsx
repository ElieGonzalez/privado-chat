import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/login-form";
import { getCurrentUserAndProfile } from "@/lib/auth/session";
import { getSafeNextPath } from "@/lib/auth/schemas";

export const metadata: Metadata = {
  title: "Iniciar sesión",
};

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; registered?: string }>;
}) {
  const ctx = await getCurrentUserAndProfile();
  if (ctx) {
    redirect("/chat");
  }

  const params = await searchParams;
  const nextPath = params.next ? getSafeNextPath(params.next) : undefined;

  return (
    <main className="flex flex-1 flex-col">
      <LoginForm
        nextPath={nextPath}
        registeredNotice={params.registered === "1"}
      />
    </main>
  );
}
