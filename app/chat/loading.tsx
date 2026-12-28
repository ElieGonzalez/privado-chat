export default function ChatListLoading() {
  return (
    <main className="fixed inset-0 mx-auto flex w-full max-w-md flex-col overflow-hidden bg-background">
      <header className="relative z-30 flex shrink-0 items-center justify-between gap-3 border-b border-zinc-800/80 bg-zinc-950 px-5 pt-[calc(env(safe-area-inset-top)+0.875rem)] pb-3.5">
        <div className="space-y-1.5">
          <div className="h-5 w-24 animate-pulse rounded-md bg-zinc-800" />
          <div className="h-3 w-32 animate-pulse rounded-md bg-zinc-900" />
        </div>
        <div className="flex gap-2">
          <div className="h-10 w-10 animate-pulse rounded-xl bg-zinc-900" />
          <div className="h-10 w-10 animate-pulse rounded-xl bg-zinc-900" />
        </div>
      </header>
      <div className="flex-1 space-y-2 px-4 py-3">
        {[1, 2, 3, 4].map((item) => (
          <div key={item} className="flex items-center gap-3.5 py-2.5">
            <div className="h-12 w-12 shrink-0 animate-pulse rounded-full bg-zinc-900" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-36 animate-pulse rounded bg-zinc-900" />
              <div className="h-3 w-52 animate-pulse rounded bg-zinc-900/70" />
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}
