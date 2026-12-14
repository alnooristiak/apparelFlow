import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'ApparelFlow — Garment Costing, Tech Pack & Approval Governance',
  description:
    'Multi-tenant apparel manufacturing costing engine with Knit/Woven consumption, SMV/CM calculation, maker-checker approvals, and PDF buyer quotations.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="overflow-x-hidden">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased overflow-x-hidden">
        {children}
      </body>
    </html>
  );
}
