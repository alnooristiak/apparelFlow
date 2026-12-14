import React from 'react';

type BadgeTone = 'slate' | 'emerald' | 'amber' | 'rose' | 'indigo' | 'sky';

const TONE_CLASSES: Record<BadgeTone, string> = {
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  amber: 'bg-amber-50 text-amber-700 border-amber-200',
  rose: 'bg-rose-50 text-rose-700 border-rose-200',
  indigo: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  sky: 'bg-sky-50 text-sky-700 border-sky-200',
};

const STATUS_TONE_MAP: Record<string, BadgeTone> = {
  APPROVED: 'emerald',
  ACTIVE: 'emerald',
  PENDING_APPROVAL: 'amber',
  TRIAL: 'sky',
  REVISION_REQUESTED: 'amber',
  DRAFT: 'slate',
  REJECTED: 'rose',
  SUSPENDED: 'rose',
  PAST_DUE: 'rose',
  LOCKED: 'indigo',
  ENTERPRISE: 'indigo',
  GROWTH: 'sky',
  STARTER: 'slate',
};

export function StatusBadge({
  label,
  tone,
}: {
  label: string;
  tone?: BadgeTone;
}) {
  const resolvedTone = tone ?? STATUS_TONE_MAP[label.toUpperCase()] ?? 'slate';
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${TONE_CLASSES[resolvedTone]}`}
    >
      {label.replaceAll('_', ' ')}
    </span>
  );
}
