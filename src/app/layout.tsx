import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'ApparelFlow — Garment Costing, Tech Pack & Approval Governance',
  description:
    'Multi-tenant apparel manufacturing costing engine with Knit/Woven consumption, SMV/CM calculation, maker-checker approvals, and PDF buyer quotations.',
};

const THEME_INIT_SCRIPT = `
try {
  var saved = localStorage.getItem('apparealflow-theme');
  var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  if (saved === 'dark' || (!saved && prefersDark)) {
    document.documentElement.classList.add('dark');
  } else {
    document.documentElement.classList.remove('dark');
  }
} catch (e) {}
`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="overflow-x-hidden" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 antialiased overflow-x-hidden transition-colors duration-150">
        {children}
      </body>
    </html>
  );
}
