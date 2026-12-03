# OrderBlock Terminal — Production Launch Guide (India / NSE F&O)

This application currently operates in **Free Open-Access Mode** as a **Pure Technical Scanner** using built-in `node:sqlite` persistence (`Node.js 24+`).

---

## 1. Infrastructure Setup (Mumbai `ap-south-1` Static-IP VPS)
1. Provision an Ubuntu Linux VPS in Mumbai (`ap-south-1`, `2 vCPU / 4 GB RAM`) with an attached **Static IPv4** address (required later if you add broker API execution under SEBI's retail algo framework).
2. Install Docker + Docker Compose (`docker compose version`) and place Nginx / Caddy in front as an **HTTPS TLS reverse proxy** forwarding traffic to `127.0.0.1:3000`.
3. Clone this repository onto the VPS, create `.env` from `.env.example`, and start the stack:
   ```bash
   cp .env.example .env
   docker compose up -d --build
   ```
4. Verify container health:
   ```bash
   curl -sI https://your-domain.in/api/health
   ```

---

## 2. Enabling Live NSE Data & Alerts
- **NSE Authorized Data Feed (Multi-User Public App)**:
  1. Execute a commercial redistribution agreement with an **NSE-authorized Real-Time Data Vendor** (e.g., TrueData, Accelpix, Global Datafeeds) or NSE Data & Analytics Limited.
  2. Wire the vendor WebSocket / tick feed into a `MarketDataAdapter` subclass (see `src/lib/adapters/dhanhq.ts`) and set vendor credentials + `ORDERBLOCK_FEED_MODE=live`.
- **Telegram Alerts**:
  1. Create a bot with `@BotFather` on Telegram and set `TELEGRAM_BOT_TOKEN=...` in `.env`.
  2. Users enter their numeric Telegram Chat ID in the **Alerts** tab (`telegram` channel); automated background scans and manual test dispatches immediately deliver live Telegram alerts.
- **HTTPS Webhooks**:
  1. Set `ORDERBLOCK_ENABLE_LIVE_WEBHOOKS=true` and `ORDERBLOCK_WEBHOOK_SECRET=<random-secret>` in `.env`.
  2. Webhook targets must use `https://` on public hosts (SSRF validation rejects `localhost`, `127.*`, `10.*`, `172.16-31.*`, `192.168.*`, and `169.254.*`). Every webhook request includes header `X-OrderBlock-Signature` (HMAC-SHA256).

---

## 3. Daily Maintenance & Backups
- **SQLite Backup**: Mount `./data:/app/data` (configured in `docker-compose.yml`). Schedule a daily safe backup cron (`sqlite3 /path/to/data/orderblock.sqlite ".backup /backups/orderblock-$(date +%F).sqlite"`).
- **Daily NSE F&O Master Sync**: Use `parseNseFnoMasterCsv` / `reconcileUniverseWithMaster` (`src/lib/market/instrument-sync.ts`) on NSE pre-market master downloads to update lot sizes and F&O ban status before `09:15 IST`.
- **Compliance Positioning**: Keep technical scanner labels (`BULLISH OB SETUP` / `BEARISH OB SETUP` / `NEUTRAL / WAIT`), explicit `[SIMULATION]` / `[LIVE]` source tags, and `ComplianceFooter` disclosures visible unless operating under a SEBI-registered Research Analyst (`INH`) registration.
