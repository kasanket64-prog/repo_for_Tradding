import type { StockMeta } from '@/lib/smc/types';

export interface NseMasterEntry {
  symbol: string;
  lotSize: number;
  sector?: string;
  banStatus: boolean;
}

export interface LotSizeChange {
  symbol: string;
  previousLotSize: number;
  newLotSize: number;
}

export interface UniverseReconcileResult {
  updatedUniverse: StockMeta[];
  lotSizeChanges: LotSizeChange[];
  bannedSymbols: string[];
  missingFromMaster: string[];
}

function splitCsvLine(line: string): string[] {
  return line.split(',').map((cell) => cell.trim().replace(/^"|"$/g, ''));
}

export function parseNseFnoMasterCsv(csvText: string): NseMasterEntry[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 2) return [];

  const headers = splitCsvLine(lines[0]).map((h) => h.toUpperCase());
  const symIdx = headers.findIndex((h) => h === 'SYMBOL' || h === 'TRADING_SYMBOL');
  const lotIdx = headers.findIndex(
    (h) => h === 'LOT_SIZE' || h === 'LOTSIZE' || h === 'MKT_LOT',
  );
  const sectorIdx = headers.findIndex((h) => h === 'SECTOR' || h === 'INDUSTRY');
  const banIdx = headers.findIndex(
    (h) => h === 'BAN' || h === 'BAN_STATUS' || h === 'MWPL_BAN',
  );

  if (symIdx < 0 || lotIdx < 0) {
    throw new Error('Master CSV must contain SYMBOL and LOT_SIZE columns');
  }

  const map = new Map<string, NseMasterEntry>();
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const symbol = (cols[symIdx] ?? '').toUpperCase();
    const lotSize = Number(cols[lotIdx]);
    if (!symbol || !Number.isFinite(lotSize) || lotSize <= 0) continue;

    const sectorRaw = sectorIdx >= 0 ? cols[sectorIdx] : undefined;
    const banRaw = (banIdx >= 0 ? cols[banIdx] ?? '' : '').toLowerCase();
    const banStatus = banRaw === 'true' || banRaw === 'yes' || banRaw === '1' || banRaw === 'ban';

    map.set(symbol, {
      symbol,
      lotSize: Math.round(lotSize),
      sector: sectorRaw && sectorRaw.length > 0 ? sectorRaw : undefined,
      banStatus,
    });
  }

  return Array.from(map.values());
}

export function reconcileUniverseWithMaster(
  universe: StockMeta[],
  entries: NseMasterEntry[],
): UniverseReconcileResult {
  const bySymbol = new Map(entries.map((e) => [e.symbol.toUpperCase(), e]));
  const lotSizeChanges: LotSizeChange[] = [];
  const bannedSymbols: string[] = [];
  const missingFromMaster: string[] = [];

  const updatedUniverse = universe.map((stock) => {
    const master = bySymbol.get(stock.symbol.toUpperCase());
    if (!master) {
      missingFromMaster.push(stock.symbol);
      return { ...stock };
    }

    if (master.banStatus) {
      bannedSymbols.push(stock.symbol);
    }

    if (master.lotSize !== stock.lotSize) {
      lotSizeChanges.push({
        symbol: stock.symbol,
        previousLotSize: stock.lotSize,
        newLotSize: master.lotSize,
      });
    }

    return {
      ...stock,
      lotSize: master.lotSize,
      sector: master.sector ?? stock.sector,
    };
  });

  return {
    updatedUniverse,
    lotSizeChanges,
    bannedSymbols,
    missingFromMaster,
  };
}
