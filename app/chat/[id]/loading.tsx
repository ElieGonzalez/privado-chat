export default function ChatRoomLoading() {
  return (
    <main className="fixed inset-0 mx-auto flex w-full max-w-md flex-col overflow-hidden bg-background">
      <header className="relative z-30 flex shrink-0 items-center gap-3 border-b border-zinc-800/80 bg-zinc-950 px-3 pt-[calc(env(safe-area-inset-top)+0.875rem)] pb-3">
        <div className="h-11 w-11 shrink-0 animate-pulse rounded-xl bg-zinc-900" />
        <div className="h-10 w-10 shrink-0 animate-pulse rounded-full bg-zinc-900" />
        <div className="space-y-1.5">
          <div className="h-4 w-28 animate-pulse rounded bg-zinc-800" />
          <div className="h-3 w-20 animate-pulse rounded bg-zinc-900" />
        </div>
      </header>
      <div className="flex-1 space-y-3 px-4 py-6">
        <div className="h-10 w-44 animate-pulse rounded-2xl bg-zinc-900" />
        <div className="ml-auto h-10 w-36 animate-pulse rounded-2xl bg-sky-500/20" />
        <div className="h-12 w-52 animate-pulse rounded-2xl bg-zinc-900" />
      </div>
      <footer className="shrink-0 border-t border-zinc-800/80 bg-zinc-950 px-3 pt-2.5 pb-[max(0.625rem,calc(env(safe-area-inset-bottom)-0.625rem))]">
        <div className="h-11 w-full animate-pulse rounded-2xl bg-zinc-900" />
      </footer>
    </main>
  );
}
