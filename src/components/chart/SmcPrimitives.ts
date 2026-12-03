import type { CanvasRenderingTarget2D } from 'fancy-canvas';
import type {
  ISeriesPrimitive,
  ISeriesPrimitivePaneRenderer,
  ISeriesPrimitivePaneView,
  SeriesAttachedParameter,
  SeriesPrimitivePaneViewZOrder,
  SeriesType,
  Time,
} from 'lightweight-charts';
import type {
  FairValueGap,
  LiquidityPool,
  OrderBlock,
  TradePlan,
} from '@/lib/smc/types';

export interface OverlayOptions {
  showOrderBlocks: boolean;
  showMitigated: boolean;
  showFvgs: boolean;
  showLiquidity: boolean;
  showSignals?: boolean;
  theme?: 'dark' | 'light';
}

interface RectShape {
  x1: number;
  x2: number;
  yTop: number;
  yBottom: number;
  yMid: number;
  fill: string;
  stroke: string;
  dashed: boolean;
  label: string;
  labelColor: string;
}

interface LineShape {
  x1: number;
  y: number;
  sweptX?: number;
  stroke: string;
  label: string;
  swept: boolean;
  sweepReclaimed: boolean;
}

interface SignalLevelShape {
  x1: number;
  y: number;
  stroke: string;
  label: string;
}

interface ProjectionArrowShape {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  stroke: string;
}

class SmcPaneRenderer implements ISeriesPrimitivePaneRenderer {
  private rects: RectShape[] = [];
  private fvgs: RectShape[] = [];
  private lines: LineShape[] = [];
  private signalLevels: SignalLevelShape[] = [];
  private projectionArrow: ProjectionArrowShape | null = null;
  private theme: 'dark' | 'light' = 'dark';

  update(
    rects: RectShape[],
    fvgs: RectShape[],
    lines: LineShape[],
    signalLevels: SignalLevelShape[],
    projectionArrow: ProjectionArrowShape | null,
    theme: 'dark' | 'light',
  ) {
    this.rects = rects;
    this.fvgs = fvgs;
    this.lines = lines;
    this.signalLevels = signalLevels;
    this.projectionArrow = projectionArrow;
    this.theme = theme;
  }

  draw(target: CanvasRenderingTarget2D): void {
    target.useBitmapCoordinateSpace((scope) => {
      const ctx = scope.context;
      const hpr = scope.horizontalPixelRatio;
      const vpr = scope.verticalPixelRatio;
      const width = scope.bitmapSize.width;
      const height = scope.bitmapSize.height;
      const pillBg =
        this.theme === 'light'
          ? 'rgba(255, 255, 255, 0.94)'
          : 'rgba(7, 10, 16, 0.9)';

      ctx.save();

      // 1. Fair Value Gaps (subtle background bands)
      for (const fvg of this.fvgs) {
        const x = Math.max(0, Math.round(fvg.x1 * hpr));
        const xEnd = Math.min(width, Math.round(fvg.x2 * hpr));
        const y1 = Math.round(Math.min(fvg.yTop, fvg.yBottom) * vpr);
        const y2 = Math.round(Math.max(fvg.yTop, fvg.yBottom) * vpr);
        const rectW = Math.max(2, xEnd - x);
        const rectH = Math.max(2, y2 - y1);
        if (y2 < 0 || y1 > height) continue;

        ctx.fillStyle = fvg.fill;
        ctx.fillRect(x, y1, rectW, rectH);
        ctx.strokeStyle = fvg.stroke;
        ctx.lineWidth = Math.max(1, hpr);
        ctx.setLineDash([3 * hpr, 3 * hpr]);
        ctx.strokeRect(x, y1, rectW, rectH);
        ctx.setLineDash([]);
      }

      // 2. Order Block rectangles + 50% equilibrium midline + compact pill tag
      for (const ob of this.rects) {
        const x = Math.max(0, Math.round(ob.x1 * hpr));
        const xEnd = Math.min(width, Math.round(ob.x2 * hpr));
        const y1 = Math.round(Math.min(ob.yTop, ob.yBottom) * vpr);
        const y2 = Math.round(Math.max(ob.yTop, ob.yBottom) * vpr);
        const yMid = Math.round(ob.yMid * vpr);
        const rectW = Math.max(4, xEnd - x);
        const rectH = Math.max(4, y2 - y1);
        if (y2 < 0 || y1 > height || rectW <= 0) continue;

        ctx.fillStyle = ob.fill;
        ctx.fillRect(x, y1, rectW, rectH);

        ctx.strokeStyle = ob.stroke;
        ctx.lineWidth = Math.max(1, hpr);
        if (ob.dashed) {
          ctx.setLineDash([4 * hpr, 3 * hpr]);
        }
        ctx.strokeRect(x, y1, rectW, rectH);
        ctx.setLineDash([]);

        // 50% equilibrium line
        ctx.beginPath();
        ctx.strokeStyle = ob.stroke;
        ctx.globalAlpha = 0.65;
        ctx.lineWidth = Math.max(1, hpr);
        ctx.setLineDash([2 * hpr, 3 * hpr]);
        ctx.moveTo(x, yMid);
        ctx.lineTo(x + rectW, yMid);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;

        if (rectW > 45 * hpr) {
          const fontSize = Math.round(10 * vpr);
          ctx.font = `600 ${fontSize}px ui-monospace, SFMono-Regular, monospace`;
          const textW = ctx.measureText(ob.label).width;
          const padX = 5 * hpr;
          const badgeW = textW + padX * 2;
          const badgeH = 14 * vpr;
          const badgeX = Math.min(width - badgeW - 6 * hpr, x + 4 * hpr);
          const badgeY = Math.max(2 * vpr, y1 + 3 * vpr);

          ctx.fillStyle = pillBg;
          ctx.fillRect(badgeX, badgeY, badgeW, badgeH);
          ctx.strokeStyle = ob.stroke;
          ctx.lineWidth = Math.max(1, hpr * 0.8);
          ctx.strokeRect(badgeX, badgeY, badgeW, badgeH);

          ctx.fillStyle = ob.labelColor;
          ctx.textBaseline = 'middle';
          ctx.fillText(ob.label, badgeX + padX, badgeY + badgeH / 2);
        }
      }

      // 3. Liquidity Pool dashed lines + sweep dot + de-overlapped pill labels
      const sortedLines = [...this.lines].sort((a, b) => a.y - b.y);
      const minGap = 18 * vpr;
      const placedTagYs: number[] = [];

      for (const ln of sortedLines) {
        const y = Math.round(ln.y * vpr);
        if (y < 0 || y > height) continue;
        const x1 = Math.max(0, Math.round(ln.x1 * hpr));

        ctx.beginPath();
        ctx.strokeStyle = ln.stroke;
        ctx.lineWidth = Math.max(1, hpr);
        ctx.setLineDash(ln.swept ? [2 * hpr, 4 * hpr] : [6 * hpr, 4 * hpr]);
        ctx.moveTo(x1, y);
        ctx.lineTo(width, y);
        ctx.stroke();
        ctx.setLineDash([]);

        if (ln.sweptX !== undefined && ln.sweptX >= 0) {
          const sx = Math.round(ln.sweptX * hpr);
          if (sx >= 0 && sx <= width) {
            if (ln.sweepReclaimed) {
              ctx.beginPath();
              ctx.fillStyle = 'rgba(245, 158, 11, 0.28)';
              ctx.arc(sx, y, 8.5 * hpr, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.beginPath();
            ctx.fillStyle = ln.sweepReclaimed ? '#fbbf24' : '#f59e0b';
            ctx.arc(sx, y, 4 * hpr, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = pillBg;
            ctx.lineWidth = Math.max(1, hpr);
            ctx.stroke();
          }
        }

        const fontSize = Math.round(10 * vpr);
        ctx.font = `600 ${fontSize}px ui-monospace, SFMono-Regular, monospace`;
        const textW = ctx.measureText(ln.label).width;
        const padX = 5 * hpr;
        const tagW = textW + padX * 2;
        const tagH = 14 * vpr;
        const tagX = Math.max(x1, width - tagW - 8 * hpr);

        let tagY = Math.max(
          4 * vpr,
          Math.min(height - tagH - 4 * vpr, y - tagH - 2 * vpr),
        );
        for (const prevY of placedTagYs) {
          if (Math.abs(tagY - prevY) < minGap) {
            tagY = prevY + minGap;
          }
        }
        if (tagY + tagH > height - 4 * vpr) {
          continue;
        }
        placedTagYs.push(tagY);

        ctx.fillStyle = pillBg;
        ctx.fillRect(tagX, tagY, tagW, tagH);
        ctx.strokeStyle = ln.stroke;
        ctx.lineWidth = Math.max(0.8, hpr * 0.7);
        ctx.strokeRect(tagX, tagY, tagW, tagH);

        ctx.fillStyle =
          this.theme === 'light' && !ln.sweepReclaimed ? '#b45309' : ln.stroke;
        ctx.textBaseline = 'middle';
        ctx.fillText(ln.label, tagX + padX, tagY + tagH / 2);
      }

      // 4. Trade Signal TP1 / TP2 / SL Projection Lines & Arrow
      if (this.projectionArrow) {
        const arr = this.projectionArrow;
        const ax1 = Math.round(arr.x1 * hpr);
        const ay1 = Math.round(arr.y1 * vpr);
        const ax2 = Math.round(arr.x2 * hpr);
        const ay2 = Math.round(arr.y2 * vpr);

        ctx.beginPath();
        ctx.strokeStyle = arr.stroke;
        ctx.globalAlpha = 0.75;
        ctx.lineWidth = Math.max(1.5, 2 * hpr);
        ctx.setLineDash([4 * hpr, 3 * hpr]);
        ctx.moveTo(ax1, ay1);
        ctx.lineTo(ax2, ay2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Arrowhead
        const angle = Math.atan2(ay2 - ay1, ax2 - ax1);
        const headLen = 7 * hpr;
        ctx.beginPath();
        ctx.fillStyle = arr.stroke;
        ctx.moveTo(ax2, ay2);
        ctx.lineTo(
          ax2 - headLen * Math.cos(angle - Math.PI / 6),
          ay2 - headLen * Math.sin(angle - Math.PI / 6),
        );
        ctx.lineTo(
          ax2 - headLen * Math.cos(angle + Math.PI / 6),
          ay2 - headLen * Math.sin(angle + Math.PI / 6),
        );
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      const sortedSignalLevels = [...this.signalLevels].sort((a, b) => a.y - b.y);
      const placedSigYs: number[] = [];

      for (const lvl of sortedSignalLevels) {
        const y = Math.round(lvl.y * vpr);
        if (y < 2 * vpr || y > height - 2 * vpr) continue;
        const x1 = Math.max(0, Math.round(lvl.x1 * hpr));

        ctx.beginPath();
        ctx.strokeStyle = lvl.stroke;
        ctx.lineWidth = Math.max(1.2, 1.5 * hpr);
        ctx.setLineDash([5 * hpr, 4 * hpr]);
        ctx.moveTo(x1, y);
        ctx.lineTo(width, y);
        ctx.stroke();
        ctx.setLineDash([]);

        const fontSize = Math.round(10 * vpr);
        ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, monospace`;
        const textW = ctx.measureText(lvl.label).width;
        const padX = 5 * hpr;
        const tagW = textW + padX * 2;
        const tagH = 15 * vpr;
        const tagX = Math.max(6 * hpr, Math.min(width - tagW - 8 * hpr, x1));

        let tagY = Math.max(
          4 * vpr,
          Math.min(height - tagH - 4 * vpr, y - tagH / 2),
        );
        for (const prevY of placedSigYs) {
          if (Math.abs(tagY - prevY) < 18 * vpr) {
            tagY = prevY + 18 * vpr;
          }
        }
        if (tagY + tagH > height - 4 * vpr) continue;
        placedSigYs.push(tagY);

        ctx.fillStyle = pillBg;
        ctx.fillRect(tagX, tagY, tagW, tagH);
        ctx.strokeStyle = lvl.stroke;
        ctx.lineWidth = Math.max(1, hpr);
        ctx.strokeRect(tagX, tagY, tagW, tagH);

        ctx.fillStyle = lvl.stroke;
        ctx.textBaseline = 'middle';
        ctx.fillText(lvl.label, tagX + padX, tagY + tagH / 2);
      }

      ctx.restore();
    });
  }
}

class SmcPaneView implements ISeriesPrimitivePaneView {
  private readonly rendererImpl = new SmcPaneRenderer();

  zOrder(): SeriesPrimitivePaneViewZOrder {
    return 'bottom';
  }

  renderer(): ISeriesPrimitivePaneRenderer | null {
    return this.rendererImpl;
  }

  getRenderer(): SmcPaneRenderer {
    return this.rendererImpl;
  }
}

/**
 * Lightweight Charts v4 Series Primitive rendering Order Blocks, FVGs, Liquidity Pools, and Trade Plans.
 */
export class SmcZoneOverlayPrimitive implements ISeriesPrimitive<Time> {
  private param: SeriesAttachedParameter<Time, SeriesType> | null = null;
  private readonly paneView = new SmcPaneView();
  private readonly paneViewsArray: readonly ISeriesPrimitivePaneView[] = [
    this.paneView,
  ];

  private orderBlocks: OrderBlock[] = [];
  private fvgs: FairValueGap[] = [];
  private liquidityPools: LiquidityPool[] = [];
  private tradePlan: TradePlan | undefined;
  private lastBar: { time: number; close: number } | undefined;
  private options: OverlayOptions = {
    showOrderBlocks: true,
    showMitigated: false,
    showFvgs: true,
    showLiquidity: true,
    showSignals: true,
    theme: 'dark',
  };

  attached(param: SeriesAttachedParameter<Time, SeriesType>): void {
    this.param = param;
    this.updateAllViews();
  }

  detached(): void {
    this.param = null;
  }

  setData(
    orderBlocks: OrderBlock[],
    fvgs: FairValueGap[],
    liquidityPools: LiquidityPool[],
    options: OverlayOptions,
    tradePlan?: TradePlan,
    lastBar?: { time: number; close: number },
  ): void {
    this.orderBlocks = orderBlocks;
    this.fvgs = fvgs;
    this.liquidityPools = liquidityPools;
    this.options = options;
    this.tradePlan = tradePlan;
    this.lastBar = lastBar;
    this.updateAllViews();
    this.param?.requestUpdate();
  }

  paneViews(): readonly ISeriesPrimitivePaneView[] {
    return this.paneViewsArray;
  }

  updateAllViews(): void {
    if (!this.param) return;
    const { chart, series } = this.param;
    const timeScale = chart.timeScale();
    const paneWidth = timeScale.width() || 1000;
    const visibleRange = timeScale.getVisibleRange();
    const visFrom = visibleRange ? Number(visibleRange.from) : -Infinity;
    const visTo = visibleRange ? Number(visibleRange.to) : Infinity;
    const isLight = this.options.theme === 'light';

    const resolveStartX = (ts: number): number | null => {
      const coord = timeScale.timeToCoordinate(ts as Time);
      if (coord !== null) return coord;
      if (ts <= visFrom) return 0;
      if (ts > visTo) return null;
      return 0;
    };

    const resolveEndX = (ts?: number): number => {
      if (!ts) return paneWidth;
      const coord = timeScale.timeToCoordinate(ts as Time);
      if (coord !== null) return coord;
      if (ts >= visTo) return paneWidth;
      return 0;
    };

    const rects: RectShape[] = [];
    if (this.options.showOrderBlocks) {
      for (const ob of this.orderBlocks) {
        if (
          !this.options.showMitigated &&
          (ob.status === 'mitigated' || ob.status === 'invalidated')
        ) {
          continue;
        }
        const x1 = resolveStartX(ob.createdTime);
        if (x1 === null) continue;
        const x2 = resolveEndX(
          ob.status === 'mitigated' || ob.status === 'invalidated'
            ? ob.mitigatedTime
            : undefined,
        );
        if (x2 <= 0) continue;

        const yTop = series.priceToCoordinate(ob.top);
        const yBottom = series.priceToCoordinate(ob.bottom);
        const yMid = series.priceToCoordinate(ob.mid);
        if (yTop === null || yBottom === null || yMid === null) continue;

        const isBull = ob.direction === 'bullish';
        const isRetest = ob.status === 'retesting';
        const isHist = ob.status === 'mitigated' || ob.status === 'invalidated';

        const fill = isHist
          ? 'rgba(100, 116, 139, 0.09)'
          : isBull
            ? isRetest
              ? 'rgba(16, 185, 129, 0.24)'
              : 'rgba(16, 185, 129, 0.14)'
            : isRetest
              ? 'rgba(244, 63, 94, 0.24)'
              : 'rgba(244, 63, 94, 0.14)';

        const stroke = isHist
          ? 'rgba(148, 163, 184, 0.4)'
          : isBull
            ? 'rgba(16, 185, 129, 0.9)'
            : 'rgba(244, 63, 94, 0.9)';

        const tagPrefix = isBull ? 'BULL OB' : 'BEAR OB';
        const suffix = isRetest
          ? 'RETEST'
          : isHist
            ? ob.status.toUpperCase()
            : `${ob.strengthScore}`;

        rects.push({
          x1,
          x2: Math.max(x1 + 24, x2),
          yTop,
          yBottom,
          yMid,
          fill,
          stroke,
          dashed: isHist,
          label: `${tagPrefix} · ${suffix}`,
          labelColor: isHist
            ? isLight
              ? '#475569'
              : '#94a3b8'
            : isBull
              ? isLight
                ? '#047857'
                : '#6ee7b7'
              : isLight
                ? '#be123c'
                : '#fda4af',
        });
      }
    }

    const fvgRects: RectShape[] = [];
    if (this.options.showFvgs) {
      const recentFvgs = this.fvgs.filter((f) => !f.filled).slice(-8);
      for (const fvg of recentFvgs) {
        const x1 = resolveStartX(fvg.time);
        if (x1 === null) continue;
        const yTop = series.priceToCoordinate(fvg.top);
        const yBottom = series.priceToCoordinate(fvg.bottom);
        if (yTop === null || yBottom === null) continue;

        const isBull = fvg.direction === 'bullish';
        fvgRects.push({
          x1,
          x2: paneWidth,
          yTop,
          yBottom,
          yMid: (yTop + yBottom) / 2,
          fill: isBull
            ? 'rgba(6, 182, 212, 0.08)'
            : 'rgba(245, 158, 11, 0.08)',
          stroke: isBull
            ? 'rgba(6, 182, 212, 0.35)'
            : 'rgba(245, 158, 11, 0.35)',
          dashed: true,
          label: 'FVG',
          labelColor: '#67e8f9',
        });
      }
    }

    const liqLines: LineShape[] = [];
    if (this.options.showLiquidity) {
      for (const pool of this.liquidityPools.slice(0, 7)) {
        const x1 = resolveStartX(pool.startTime);
        if (x1 === null) continue;
        const y = series.priceToCoordinate(pool.price);
        if (y === null) continue;

        const sweptCoord =
          pool.swept && pool.sweptTime
            ? timeScale.timeToCoordinate(pool.sweptTime as Time)
            : null;

        const label = pool.sweepReclaimed
          ? `${pool.kind} RECLAIMED ₹${pool.price.toFixed(1)}`
          : pool.swept
            ? `${pool.kind} SWEPT ₹${pool.price.toFixed(1)}`
            : `${pool.kind} (${pool.touchCount}x) ₹${pool.price.toFixed(1)}`;

        liqLines.push({
          x1,
          y,
          sweptX: sweptCoord !== null ? sweptCoord : undefined,
          stroke: pool.sweepReclaimed
            ? '#f59e0b'
            : pool.swept
              ? 'rgba(245, 158, 11, 0.6)'
              : 'rgba(245, 158, 11, 0.85)',
          label,
          swept: pool.swept,
          sweepReclaimed: pool.sweepReclaimed,
        });
      }
    }

    const signalLevels: SignalLevelShape[] = [];
    let projectionArrow: ProjectionArrowShape | null = null;

    if (this.options.showSignals && this.tradePlan) {
      const lastXRaw = this.lastBar
        ? timeScale.timeToCoordinate(this.lastBar.time as Time)
        : null;
      const anchorX =
        lastXRaw !== null
          ? Math.max(40, Math.min(paneWidth - 130, lastXRaw))
          : Math.max(40, paneWidth - 170);

      if (this.tradePlan.action === 'BUY' || this.tradePlan.action === 'SELL') {
        const yTp1 = series.priceToCoordinate(this.tradePlan.tp1);
        const yTp2 = series.priceToCoordinate(this.tradePlan.tp2);
        const ySl = series.priceToCoordinate(this.tradePlan.stopLoss);

        if (yTp1 !== null) {
          signalLevels.push({
            x1: anchorX,
            y: yTp1,
            stroke: '#10b981',
            label: `REF T1 ₹${this.tradePlan.tp1.toFixed(2)}`,
          });
        }
        if (yTp2 !== null) {
          signalLevels.push({
            x1: anchorX,
            y: yTp2,
            stroke: '#34d399',
            label: `REF T2 ₹${this.tradePlan.tp2.toFixed(2)}`,
          });
        }
        if (ySl !== null) {
          signalLevels.push({
            x1: anchorX,
            y: ySl,
            stroke: '#f43f5e',
            label: `INV ₹${this.tradePlan.stopLoss.toFixed(2)}`,
          });
        }

        if (this.lastBar && yTp1 !== null && lastXRaw !== null) {
          const yClose = series.priceToCoordinate(this.lastBar.close);
          if (yClose !== null) {
            const targetX = Math.min(paneWidth - 12, lastXRaw + 44);
            const targetY = yClose + (yTp1 - yClose) * 0.6;
            projectionArrow = {
              x1: lastXRaw,
              y1: yClose,
              x2: targetX,
              y2: targetY,
              stroke:
                this.tradePlan.action === 'BUY' ? '#10b981' : '#f43f5e',
            };
          }
        }
      } else if (this.lastBar) {
        const yHold = series.priceToCoordinate(this.lastBar.close);
        if (yHold !== null) {
          signalLevels.push({
            x1: anchorX,
            y: yHold,
            stroke: '#f59e0b',
            label: 'NEUTRAL · WAIT FOR ZONE',
          });
        }
      }
    }

    this.paneView
      .getRenderer()
      .update(
        rects,
        fvgRects,
        liqLines,
        signalLevels,
        projectionArrow,
        this.options.theme ?? 'dark',
      );
  }
}
