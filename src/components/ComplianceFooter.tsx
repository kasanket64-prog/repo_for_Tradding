'use client';

import { useState } from 'react';
import { AlertTriangle, FileCheck2, ShieldAlert, X } from 'lucide-react';
import {
  SEBI_FULL_DISCLOSURES,
  SEBI_SHORT_DISCLAIMER,
} from '@/lib/compliance/sebi';
import type { NseSessionStatus } from '@/lib/market/nse-hours';
import type { ScanMeta } from '@/lib/smc/types';

interface ComplianceFooterProps {
  scanMeta: ScanMeta | null;
  nseSession: NseSessionStatus | null;
}

export function ComplianceFooter({
  scanMeta,
  nseSession,
}: ComplianceFooterProps) {
  const [modalOpen, setModalOpen] = useState(false);

  const feedLabel =
    scanMeta?.adapterMode === 'broker'
      ? `LIVE · ${scanMeta.adapterName}`
      : scanMeta?.adapterMode === 'csv'
        ? 'CSV IMPORT'
        : 'SIMULATION';

  return (
    <>
      <footer className="border-t border-[var(--ob-border)] bg-[var(--ob-panel)]/90 px-4 py-2.5 text-[11px]">
        <div className="mx-auto flex max-w-[1920px] flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 font-mono">
            {nseSession && (
              <span
                className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                  nseSession.isLiveTradingHours
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                    : 'border-slate-500/40 bg-slate-500/10 text-[var(--ob-text-muted)]'
                }`}
              >
                {nseSession.label} · {nseSession.istTimeLabel}
              </span>
            )}
            <span className="rounded border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
              FEED: {feedLabel}
            </span>
            <span className="inline-flex items-center gap-1.5 font-sans text-[11px] text-[var(--ob-text-subtle)]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" />
              {SEBI_SHORT_DISCLAIMER}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-card)] px-2.5 py-1 font-mono text-[10px] font-semibold text-cyan-300 transition hover:border-cyan-500/40"
          >
            <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>SEBI Risk Disclosure &amp; Data Policy</span>
          </button>
        </div>
      </footer>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="SEBI Risk Disclosures and NSE Data Policy"
        >
          <div
            className="w-full max-w-2xl rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-panel)] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--ob-border)] px-5 py-3.5">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-amber-400" aria-hidden="true" />
                <h2 className="font-mono text-sm font-bold text-[var(--ob-text)]">
                  SEBI Compliance, Derivatives Risk &amp; NSE Data Disclosures
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close compliance disclosures"
                className="rounded-lg border border-[var(--ob-border)] p-1 text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="max-h-[75vh] space-y-3 overflow-y-auto p-5 text-xs leading-relaxed">
              {SEBI_FULL_DISCLOSURES.map((sec) => (
                <section
                  key={sec.id}
                  className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-card)] p-3.5"
                >
                  <h3 className="font-mono text-xs font-bold text-emerald-400">
                    {sec.title}
                  </h3>
                  <p className="mt-1.5 text-[var(--ob-text-muted)]">{sec.body}</p>
                </section>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
