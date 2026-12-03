import { NextRequest } from 'next/server';
import { getScannerEngine } from '@/lib/engine/scanner';
import type { Timeframe } from '@/lib/smc/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const VALID_TF = new Set<Timeframe>(['1m', '5m', '15m', '1h']);

export async function GET(request: NextRequest) {
  const tfRaw = (request.nextUrl.searchParams.get('timeframe') ?? '5m') as Timeframe;
  const timeframe: Timeframe = VALID_TF.has(tfRaw) ? tfRaw : '5m';
  const engine = getScannerEngine();
  const encoder = new TextEncoder();

  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;

      const sendEvent = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
          );
        } catch {
          closed = true;
          cleanup?.();
        }
      };

      // Send initial snapshot immediately upon subscription.
      sendEvent('board', engine.getBoard({ timeframe }));

      const unsubscribe = engine.subscribe(() => {
        sendEvent('board', engine.getBoard({ timeframe }));
      });

      const keepalive = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(': keepalive\n\n'));
        } catch {
          closed = true;
          cleanup?.();
        }
      }, 15000);

      cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(keepalive);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // Stream may already be closed by client abort.
        }
      };

      request.signal.addEventListener('abort', () => {
        cleanup?.();
      });
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
