import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'ORDERBLOCK // NSE F&O Institutional SMC & Liquidity Terminal',
  description:
    'Clean-room Indian F&O Smart Money Concepts dashboard with Order-Block Tile Grids, Dual Strength Board, Market X-Ray, and Interactive SMC Charts.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-theme="dark" className="dark">
      <body className="min-h-screen bg-[var(--ob-bg)] font-sans text-[var(--ob-text)] antialiased selection:bg-emerald-500/30 selection:text-emerald-200">
        {children}
      </body>
    </html>
  );
}
