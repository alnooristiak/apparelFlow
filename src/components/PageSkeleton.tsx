import React from 'react';

export function PageSkeleton() {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 md:pl-64">
      <div className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 px-4 py-5 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl space-y-2">
          <div className="h-6 w-56 animate-pulse rounded-md bg-slate-200 dark:bg-slate-800" />
          <div className="h-4 w-80 max-w-full animate-pulse rounded-md bg-slate-100 dark:bg-slate-800/70" />
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-4"
            >
              <div className="h-3 w-24 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="mt-3 h-7 w-20 rounded bg-slate-200 dark:bg-slate-800" />
            </div>
          ))}
        </div>

        <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-5 space-y-3">
          <div className="h-5 w-44 rounded bg-slate-200 dark:bg-slate-800" />
          <div className="h-10 w-full rounded bg-slate-100 dark:bg-slate-800/70" />
          <div className="h-10 w-full rounded bg-slate-100 dark:bg-slate-800/70" />
          <div className="h-10 w-full rounded bg-slate-100 dark:bg-slate-800/70" />
        </div>
      </div>
    </div>
  );
}
