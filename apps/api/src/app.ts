import type { HealthResponse } from '@payli/contracts';
import { Hono } from 'hono';

import { ApiError, errorHandler, notFoundHandler } from './errors.ts';

export interface AppDeps {
  /** Vérifie que la base répond (`createDb().ping`). */
  pingDb: () => Promise<void>;
  /** Délai maximal du ping de la base dans `/health`. 2 s par défaut. */
  healthTimeoutMs?: number;
}

async function withTimeout(promise: Promise<void>, ms: number): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Délai dépassé (${String(ms)} ms)`));
    }, ms);
  });
  try {
    await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export function createApp({ pingDb, healthTimeoutMs = 2_000 }: AppDeps) {
  const app = new Hono().get('/health', async (c) => {
    try {
      await withTimeout(pingDb(), healthTimeoutMs);
    } catch (cause) {
      console.error('Healthcheck : base de données injoignable', cause);
      throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'Base de données injoignable', { cause });
    }
    return c.json({ status: 'ok', db: 'ok' } satisfies HealthResponse, 200);
  });

  app.onError(errorHandler);
  app.notFound(notFoundHandler);
  return app;
}

export type AppType = ReturnType<typeof createApp>;
