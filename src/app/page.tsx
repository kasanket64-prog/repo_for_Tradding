import { TerminalClient } from '@/components/TerminalClient';
import { getScannerEngine } from '@/lib/engine/scanner';

export const dynamic = 'force-dynamic';

export default function HomePage() {
  const engine = getScannerEngine();
  const initialBoard = engine.getBoard({ timeframe: '5m' });
  const defaultSymbol = initialBoard.rows[0]?.symbol ?? 'HDFCBANK';
  const initialDetail = engine.getSymbolDetail(defaultSymbol, '5m');

  return (
    <TerminalClient
      initialBoard={initialBoard}
      initialDetail={initialDetail}
    />
  );
}
