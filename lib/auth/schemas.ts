import { z } from "zod";

export function normalizeInviteCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, "");
}

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase().replace(/^@+/, "");
}

export function getSafeNextPath(raw: string | null | undefined): string {
  if (!raw) return "/chat";
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return "/chat";
  }
  if (trimmed === "/login" || trimmed === "/onboarding") {
    return "/chat";
  }
  return trimmed;
}

export const inviteCodeSchema = z
  .string()
  .transform(normalizeInviteCode)
  .pipe(
    z
      .string()
      .min(4, "Ingresá un código de invitación válido.")
      .max(32, "El código de invitación es demasiado largo.")
      .regex(
        /^[A-Z0-9-]+$/,
        "El código solo puede contener letras, números y guiones.",
      ),
  );

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Ingresá un correo electrónico válido."),
  password: z.string().min(1, "Ingresá tu contraseña."),
  next: z.string().optional(),
});

export const registerWithInviteSchema = z.object({
  code: inviteCodeSchema,
  displayName: z
    .string()
    .trim()
    .min(2, "Tu nombre debe tener al menos 2 caracteres.")
    .max(50, "Tu nombre no puede superar los 50 caracteres."),
  username: z
    .string()
    .transform(normalizeUsername)
    .pipe(
      z
        .string()
        .min(3, "El usuario debe tener al menos 3 caracteres.")
        .max(24, "El usuario no puede superar los 24 caracteres.")
        .regex(
          /^[a-z0-9._-]+$/,
          "El usuario solo puede tener letras minúsculas, números, punto, guion o guion bajo.",
        ),
    ),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Ingresá un correo electrónico válido."),
  password: z
    .string()
    .min(8, "La contraseña debe tener al menos 8 caracteres.")
    .max(128, "La contraseña es demasiado larga."),
});
