'use client';

import { Cable, ShieldCheck, X } from 'lucide-react';
import { BROKER_ADAPTER_BLUEPRINTS } from '@/lib/adapters/broker-stub';

interface BrokerModalProps {
  open: boolean;
  onClose: () => void;
}

export function BrokerModal({ open, onClose }: BrokerModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-3xl rounded-lg border border-[#243047] bg-[#0d121c] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#1c2536] px-4 py-3">
          <div className="flex items-center gap-2">
            <Cable className="h-4 w-4 text-amber-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              Pluggable Live Indian Broker Feed Architecture
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-[#161f30] hover:text-slate-200"
            aria-label="Close broker architecture modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[75vh] space-y-3 overflow-y-auto p-4 text-xs">
          <div className="flex items-start gap-2.5 rounded border border-emerald-500/30 bg-emerald-500/10 p-3 text-slate-200">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <div>
              <p className="font-medium text-emerald-300">
                Zero-Refactor Adapter Boundary (src/lib/adapters/types.ts)
              </p>
              <p className="mt-0.5 text-slate-300">
                The SMC detector, strength scoring, SSE broadcast, and Lightweight Charts overlay depend solely on{' '}
                <code className="rounded bg-[#070a10] px-1 py-0.5 font-mono text-[11px] text-cyan-300">
                  MarketDataAdapter
                </code>
                . Swap <code className="font-mono text-cyan-300">SimulatedNseFnoAdapter</code> for any subclass of{' '}
                <code className="font-mono text-cyan-300">BrokerFeedAdapter</code> to stream authorized live NSE ticks.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {BROKER_ADAPTER_BLUEPRINTS.map((bp) => (
              <div
                key={bp.id}
                className="flex flex-col justify-between rounded border border-[#1c2536] bg-[#070a10] p-3"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold text-slate-100">{bp.broker}</h3>
                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                      {bp.id}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-cyan-300">{bp.transport}</p>
                  <p className="mt-1 text-[11px] text-slate-400">{bp.rateLimitNote}</p>

                  <div className="mt-2 flex flex-wrap gap-1">
                    {bp.envVars.map((envName) => (
                      <code
                        key={envName}
                        className="rounded border border-[#1f293b] bg-[#0d121c] px-1.5 py-0.5 font-mono text-[10px] text-emerald-300"
                      >
                        {envName}
                      </code>
                    ))}
                  </div>
                </div>

                <pre className="mt-2.5 overflow-x-auto rounded border border-[#151e2e] bg-[#0a0f18] p-2 font-mono text-[10px] leading-relaxed text-slate-300">
                  {bp.sampleSnippet}
                </pre>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
