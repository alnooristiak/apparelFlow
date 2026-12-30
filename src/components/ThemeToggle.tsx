'use client';

import React, { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const [mounted, setMounted] = useState(false);
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    setMounted(true);
    setIsDark(document.documentElement.classList.contains('dark'));
  }, []);

  function toggleTheme() {
    const nextDark = !isDark;
    setIsDark(nextDark);
    document.documentElement.classList.toggle('dark', nextDark);
    try {
      localStorage.setItem('apparealflow-theme', nextDark ? 'dark' : 'light');
    } catch {
      // Ignore storage failures
    }
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={mounted && isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={mounted && isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:border-slate-600 cursor-pointer ${
        compact ? 'p-2' : 'px-3 py-1.5 text-xs font-medium'
      }`}
    >
      {mounted && isDark ? (
        <>
          <Sun className="h-3.5 w-3.5 text-amber-400" />
          {!compact ? <span>Light</span> : null}
        </>
      ) : (
        <>
          <Moon className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
          {!compact ? <span>Dark</span> : null}
        </>
      )}
    </button>
  );
}
