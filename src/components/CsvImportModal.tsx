'use client';

import { useState } from 'react';
import { FileSpreadsheet, Sparkles, Upload, X } from 'lucide-react';
import { SAMPLE_NSE_CSV } from '@/lib/adapters/csv';
import type { Timeframe } from '@/lib/smc/types';

interface CsvImportModalProps {
  open: boolean;
  defaultTimeframe: Timeframe;
  onClose: () => void;
  onImported: (symbol: string, timeframe: Timeframe) => void;
}

export function CsvImportModal({
  open,
  defaultTimeframe,
  onClose,
  onImported,
}: CsvImportModalProps) {
  const [symbol, setSymbol] = useState('RELIANCE_CSV');
  const [sector, setSector] = useState('Custom CSV');
  const [timeframe, setTimeframe] = useState<Timeframe>(defaultTimeframe);
  const [csvText, setCsvText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    const text = await file.text();
    setCsvText(text);
    const derived = file.name.replace(/\.csv$/i, '').replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase();
    if (derived) setSymbol(derived);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol,
          sector,
          timeframe,
          csvText,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        symbol?: string;
        timeframe?: Timeframe;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.symbol) {
        setError(json.error ?? 'Failed to import CSV.');
        return;
      }
      onImported(json.symbol, json.timeframe ?? timeframe);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error importing CSV.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-lg border border-[#243047] bg-[#0d121c] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#1c2536] px-4 py-3">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              Import OHLCV CSV (TradingView / Zerodha / NSE)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-[#161f30] hover:text-slate-200"
            aria-label="Close CSV import modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-400">
                Symbol
              </label>
              <input
                type="text"
                required
                value={symbol}
                onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                placeholder="RELIANCE"
                className="w-full rounded border border-[#1c2536] bg-[#070a10] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-cyan-500/50 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-400">
                Sector Label
              </label>
              <input
                type="text"
                value={sector}
                onChange={(e) => setSector(e.target.value)}
                placeholder="Custom CSV"
                className="w-full rounded border border-[#1c2536] bg-[#070a10] px-2.5 py-1.5 text-xs text-slate-100 focus:border-cyan-500/50 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-400">
                Timeframe
              </label>
              <select
                value={timeframe}
                onChange={(e) => setTimeframe(e.target.value as Timeframe)}
                className="w-full rounded border border-[#1c2536] bg-[#070a10] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-cyan-500/50 focus:outline-none"
              >
                <option value="1m">1m</option>
                <option value="5m">5m</option>
                <option value="15m">15m</option>
                <option value="1h">1h</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-[#1c2536] bg-[#121a28] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/40">
              <Upload className="h-3.5 w-3.5 text-cyan-400" />
              <span>Choose .csv file</span>
              <input
                type="file"
                accept=".csv,.txt"
                onChange={(e) => void handleFileChange(e.target.files?.[0] ?? null)}
                className="hidden"
              />
            </label>

            <button
              type="button"
              onClick={() => {
                setSymbol('RELIANCE_CSV');
                setSector('Energy');
                setCsvText(SAMPLE_NSE_CSV);
                setError(null);
              }}
              className="inline-flex items-center gap-1.5 rounded border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Load Sample NSE CSV</span>
            </button>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-400">
              OHLCV CSV Content (headers: time/date, open, high, low, close, volume)
            </label>
            <textarea
              rows={8}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={'time,open,high,low,close,volume\n1796269500,2480.0,2484.5,2478.0,2482.2,65000\n...'}
              className="w-full rounded border border-[#1c2536] bg-[#070a10] p-2.5 font-mono text-[11px] text-slate-200 placeholder-slate-600 focus:border-cyan-500/50 focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-[#1c2536] px-3 py-1.5 text-xs text-slate-300 hover:bg-[#141c2b]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !csvText.trim()}
              className="rounded border border-emerald-500/50 bg-emerald-500/20 px-4 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-50"
            >
              {submitting ? 'Analyzing...' : 'Analyze & Pin to Board'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
