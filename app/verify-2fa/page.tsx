import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { VerifyFaceIdCard } from "@/components/auth/verify-faceid-card";
import { requireAuth } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Verificar con Face ID",
};

export const dynamic = "force-dynamic";

export default async function VerifyTwoFactorPage() {
  const { profile } = await requireAuth();

  if (!profile.mfa_faceid_enabled) {
    redirect("/chat");
  }

  return <VerifyFaceIdCard displayName={profile.display_name} />;
}
