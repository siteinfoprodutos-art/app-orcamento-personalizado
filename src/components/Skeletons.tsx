export function AppBootstrapSkeleton() {
  return (
    <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#0B0F17] p-4 sm:p-8 flex flex-col gap-6 max-w-6xl mx-auto">
      <div className="h-14 rounded-2xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-28 rounded-2xl bg-white dark:bg-[#131924] border border-slate-200/80 dark:border-slate-800 animate-pulse"
          />
        ))}
      </div>
      <div className="h-64 rounded-2xl bg-white dark:bg-[#131924] border border-slate-200/80 dark:border-slate-800 animate-pulse" />
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-28 rounded-2xl bg-white dark:bg-[#131924] border border-slate-200/80 dark:border-slate-800 p-5 animate-pulse space-y-3"
          >
            <div className="h-3 w-24 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="h-7 w-14 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="h-3 w-20 rounded bg-slate-100 dark:bg-slate-800/60" />
          </div>
        ))}
      </div>
      <div className="h-44 rounded-2xl bg-white dark:bg-[#131924] border border-slate-200/80 dark:border-slate-800 animate-pulse" />
      <div className="space-y-3">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-28 rounded-2xl bg-white dark:bg-[#131924] border border-slate-200/80 dark:border-slate-800 animate-pulse"
          />
        ))}
      </div>
    </div>
  );
}

export function PublicQuoteSkeleton() {
  return (
    <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#0B0F17] py-6 sm:py-10 px-4">
      <div className="max-w-3xl mx-auto space-y-5">
        <div className="h-28 rounded-2xl bg-white dark:bg-[#131924] border border-slate-200/80 dark:border-slate-800 animate-pulse" />
        <div className="h-36 rounded-2xl bg-white dark:bg-[#131924] border border-slate-200/80 dark:border-slate-800 animate-pulse" />
        <div className="h-48 rounded-2xl bg-white dark:bg-[#131924] border border-slate-200/80 dark:border-slate-800 animate-pulse" />
        <div className="h-48 rounded-2xl bg-white dark:bg-[#131924] border border-slate-200/80 dark:border-slate-800 animate-pulse" />
      </div>
    </div>
  );
}
