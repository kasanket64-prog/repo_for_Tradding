'use client';

import { useEffect, useState } from 'react';
import { Settings2, X } from 'lucide-react';
import {
  DEFAULT_SCANNER_CONFIG,
  type ScannerCadence,
  type ScannerConfig,
} from '@/lib/smc/types';

interface SettingsModalProps {
  open: boolean;
  config: ScannerConfig;
  cadence: ScannerCadence;
  onClose: () => void;
  onSave: (config: ScannerConfig, cadence: ScannerCadence) => Promise<void>;
}

export function SettingsModal({
  open,
  config,
  cadence,
  onClose,
  onSave,
}: SettingsModalProps) {
  const [draft, setDraft] = useState<ScannerConfig>(config);
  const [draftCadence, setDraftCadence] = useState<ScannerCadence>(cadence);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft(config);
      setDraftCadence(cadence);
    }
  }, [open, config, cadence]);

  if (!open) return null;

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(draft, draftCadence);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-lg border border-[#243047] bg-[#0d121c] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#1c2536] px-4 py-3">
          <div className="flex items-center gap-2">
            <Settings2 className="h-4 w-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              SMC Scanner Parameters
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-[#161f30] hover:text-slate-200"
            aria-label="Close settings modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleApply} className="space-y-4 p-4 text-xs">
          <div>
            <div className="mb-1 flex justify-between text-slate-300">
              <span>Swing Pivot Lookback (N bars)</span>
              <span className="font-mono text-cyan-300">{draft.swingLookback}</span>
            </div>
            <input
              type="range"
              min={2}
              max={6}
              step={1}
              value={draft.swingLookback}
              onChange={(e) =>
                setDraft({ ...draft, swingLookback: Number(e.target.value) })
              }
              className="w-full accent-cyan-400"
            />
          </div>

          <div>
            <div className="mb-1 flex justify-between text-slate-300">
              <span>Displacement Impulse Threshold (ATR ×)</span>
              <span className="font-mono text-cyan-300">
                {draft.displacementAtrMult.toFixed(2)}x
              </span>
            </div>
            <input
              type="range"
              min={1.0}
              max={2.4}
              step={0.05}
              value={draft.displacementAtrMult}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  displacementAtrMult: Number(e.target.value),
                })
              }
              className="w-full accent-cyan-400"
            />
          </div>

          <div>
            <div className="mb-1 flex justify-between text-slate-300">
              <span>EQH/EQL Liquidity Tolerance (%)</span>
              <span className="font-mono text-amber-300">
                {draft.liquidityTolerancePct.toFixed(2)}%
              </span>
            </div>
            <input
              type="range"
              min={0.05}
              max={0.5}
              step={0.01}
              value={draft.liquidityTolerancePct}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  liquidityTolerancePct: Number(e.target.value),
                })
              }
              className="w-full accent-amber-400"
            />
          </div>

          <label className="flex items-center justify-between rounded border border-[#1c2536] bg-[#070a10] px-3 py-2">
            <div>
              <div className="font-medium text-slate-200">
                Require Fair Value Gap (FVG) Confluence
              </div>
              <div className="text-[11px] text-slate-500">
                Only surface Order Blocks paired with a 3-bar imbalance
              </div>
            </div>
            <input
              type="checkbox"
              checked={draft.requireFvg}
              onChange={(e) =>
                setDraft({ ...draft, requireFvg: e.target.checked })
              }
              className="h-4 w-4 accent-emerald-400"
            />
          </label>

          <div>
            <div className="mb-1.5 text-slate-300">Live Scan Cadence</div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['fast15s', '15s Live'],
                  ['standard60s', '60s Bar'],
                  ['paused', 'Paused'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setDraftCadence(id)}
                  className={`rounded border py-1.5 font-mono transition ${
                    draftCadence === id
                      ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200'
                      : 'border-[#1c2536] bg-[#070a10] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => setDraft({ ...DEFAULT_SCANNER_CONFIG })}
              className="text-slate-400 underline hover:text-slate-200"
            >
              Reset Defaults
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded border border-[#1c2536] px-3 py-1.5 text-slate-300 hover:bg-[#141c2b]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded border border-cyan-500/50 bg-cyan-500/20 px-4 py-1.5 font-semibold text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-50"
              >
                {saving ? 'Rescanning...' : 'Apply & Rescan'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
