import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { OnboardingFlow } from "@/components/auth/onboarding-flow";
import { getCurrentUserAndProfile } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Invitación",
};

export const dynamic = "force-dynamic";

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}) {
  const ctx = await getCurrentUserAndProfile();
  if (ctx) {
    redirect("/chat");
  }

  const params = await searchParams;

  return (
    <main className="flex flex-1 flex-col">
      <OnboardingFlow initialCode={params.code ?? ""} />
    </main>
  );
}
