import { redirect } from "next/navigation";
import { getCurrentUserAndProfile } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const ctx = await getCurrentUserAndProfile();
  if (ctx) {
    redirect("/chat");
  }
  redirect("/login");
}
