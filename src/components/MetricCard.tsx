import React from 'react';
import type { ReactNode } from 'react';

export function MetricCard({
  label,
  value,
  subValue,
  icon,
  accentClass = 'text-slate-900 dark:text-slate-100',
}: {
  label: string;
  value: string;
  subValue?: string;
  icon?: ReactNode;
  accentClass?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition-all duration-150 hover:border-indigo-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-700">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {label}
        </p>
        {icon ? <div className="text-slate-400 dark:text-slate-500 shrink-0">{icon}</div> : null}
      </div>
      <p className={`mt-2 text-2xl font-semibold tracking-tight tabular-nums ${accentClass}`}>
        {value}
      </p>
      {subValue ? (
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">{subValue}</p>
      ) : null}
    </div>
  );
}
