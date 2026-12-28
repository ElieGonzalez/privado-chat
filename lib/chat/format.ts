export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function getLocalDayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function formatMessageTime(iso: string): string {
  return new Intl.DateTimeFormat("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

export function formatConversationTime(iso: string): string {
  const date = new Date(iso);
  const now = new Date();

  const todayKey = getLocalDayKey(now.toISOString());
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const yesterdayKey = getLocalDayKey(yesterday.toISOString());
  const dateKey = getLocalDayKey(iso);

  if (dateKey === todayKey) {
    return formatMessageTime(iso);
  }
  if (dateKey === yesterdayKey) {
    return "Ayer";
  }

  return new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    month: "short",
  }).format(date);
}

export function formatDayLabel(iso: string): string {
  const date = new Date(iso);
  const now = new Date();

  const todayKey = getLocalDayKey(now.toISOString());
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const yesterdayKey = getLocalDayKey(yesterday.toISOString());
  const dateKey = getLocalDayKey(iso);

  if (dateKey === todayKey) return "Hoy";
  if (dateKey === yesterdayKey) return "Ayer";

  return new Intl.DateTimeFormat("es-AR", {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(date);
}
