# (Project) OrderBlock — Market Analytics Terminal

OrderBlock is a Next.js market-analysis prototype for NSE F&O screening, technical chart overlays, backtesting and paper trading. Its default market feed is simulated; authorized live data requires separate provider configuration and verification.

> **Disclaimer:** The built-in market feed is a deterministic simulator, and the toggleable **Buy / Sell / Hold** technical projection is a rule-based SMC heuristic for development and educational purposes only—not financial advice.

---

## Key Features

- **OB Tiles (`OB Tiles`):** Bullish & Bearish Order-Block heatmap grids showing 16-bin horizontal volume/OB profiles, 5-dot conviction meters, rank badges, floating LTP pills, and `R:R` footers.
- **Intraday Strength Board (`Strength Board`):** Side-by-side Top 20 Bullish vs. Top 20 Bearish ranked boards with strength meter bars, retest/sweep pills, and instant search/sector filtering.
- **Market X-Ray (`Market X-Ray`):** Leading vs. Lagging sector breadth banner, 10-segment Sector Strength Ladder, and an interactive 200-stock Conviction vs. Momentum scatter map.
- **All 200 Table (`All 200`):** Sortable, filterable screener table across all 200 NSE F&O contracts with sparklines and confluence tags.
- **Interactive SMC Chart & Trade Projections (`StockDetailModal`):**
  - Order Block zones (unmitigated / retesting / mitigated / invalidated) with 50% equilibrium lines
  - Fair Value Gaps (`FVG`), `EQH` / `EQL` / `PDH` / `PDL` liquidity pools with sweep markers, and `BOS` / `CHoCH` structure breaks
  - Toggleable **Buy / Sell / Hold** marker & TP1/TP2/SL projection overlay
- **OHLCV CSV Importer:** Upload or paste TradingView / Zerodha / NSE OHLCV CSV files (includes a 1-click sample NSE CSV).
- **Dark & Light Theme + Live SSE Stream:** Real-time Server-Sent Events (`/api/stream`) with configurable SMC parameters and scan cadences.

---

## Architecture

```text
src/
├── app/
│   ├── api/
│   │   ├── board/route.ts           # Filtered & ranked 200-stock board snapshot
│   │   ├── import/route.ts          # OHLCV CSV validation & pinning
│   │   ├── scan/route.ts            # Manual bar step & SMC config/cadence updates
│   │   ├── stream/route.ts          # Live SSE stream
│   │   └── symbol/[ticker]/route.ts # Per-symbol candles, SMC zones & MTF summary
│   ├── globals.css                  # Dark/light CSS variables & glow utilities
│   ├── layout.tsx
│   └── page.tsx
├── components/
│   ├── chart/
│   │   ├── SmcChart.tsx             # TradingView Lightweight Charts v4 wrapper + toggles
│   │   └── SmcPrimitives.ts         # HiDPI canvas primitive for OBs, FVGs, Liquidity & TP/SL
│   ├── AlertsRail.tsx
│   ├── BrokerModal.tsx
│   ├── CsvImportModal.tsx
│   ├── DualStrengthBoard.tsx
│   ├── MarketXRay.tsx
│   ├── ObTileGrid.tsx
│   ├── SettingsModal.tsx
│   ├── StockDetailModal.tsx
│   ├── StrengthBoard.tsx
│   ├── TerminalClient.tsx
│   └── TopBar.tsx
└── lib/
    ├── adapters/
    │   ├── broker-stub.ts           # Zerodha Kite, DhanHQ, Upstox & Fyers adapter blueprints
    │   ├── csv.ts                   # OHLCV CSV parser + SAMPLE_NSE_CSV
    │   ├── simulator.ts             # Deterministic 200-stock NSE F&O simulator
    │   └── types.ts                 # MarketDataAdapter interface
    ├── engine/
    │   └── scanner.ts               # Singleton OrderBlockScannerEngine
    ├── market/
    │   └── universe.ts              # 200 NSE F&O contracts metadata
    └── smc/
        ├── detector.ts              # Zero-lookahead BOS/CHoCH, FVG, OB & Liquidity detector
        ├── indicators.ts            # ATR, RVOL, VWAP, swings & volume profile
        ├── scoring.ts               # Composite strength score, R:R & board row builder
        ├── signals.ts               # Rule-based Buy/Sell/Hold markers & TradePlan generator
        └── types.ts
```

---

## Local Development

```bash
npm install
npm test        # Runs Node.js built-in unit tests via tsc + node --test
npm run typecheck
npm run build
npm run start   # Starts production server on http://localhost:3000
```

For hot-reload development:

```bash
npm run dev
```

---

## Connecting a Live Indian Broker Feed

All SMC detection, scoring, SSE streaming, and UI layers communicate exclusively through `MarketDataAdapter` (`src/lib/adapters/types.ts`). Subclass `BrokerFeedAdapter` (`src/lib/adapters/broker-stub.ts`) using your authorized credentials for **Zerodha Kite Connect**, **DhanHQ v2**, **Upstox v2**, or **Fyers v3** and swap it into `OrderBlockScannerEngine` (`src/lib/engine/scanner.ts`).

## System overview

```mermaid
flowchart LR
    S[Simulator or CSV data] --> A[Market data adapter]
    L[Authorized provider integration] -.-> A
    A --> E[Scanner and technical indicators]
    E --> API[Next.js API]
    API --> UI[Analytics terminal]
    A --> B[Backtest and paper trading]
    B --> DB[(Local SQLite storage)]
```

## Validation and limitations

The repository contains tests for indicators, CSV parsing, feed status, options, database authentication, backtesting, alerts and security. Run the documented test and build commands before deployment. Simulator results and historical backtests do not establish live profitability. Market data rights, feed freshness, execution assumptions and transaction costs require independent review. Keep broker credentials private and distinguish simulated trades from actual orders. No live order execution or newly verified performance is claimed by this documentation update.
