import { createApp } from '@payli/api';
import { offlineAuth, offlineDb } from '@payli/api/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiClientError, createApiClient, unwrap } from './api.ts';

/** Client typé branché directement sur l'app Hono, sans serveur HTTP. */
function clientFor(pingDb: () => Promise<void>) {
  const app = createApp({ auth: offlineAuth(), db: offlineDb(), pingDb, healthTimeoutMs: 50 });
  return createApiClient('http://api.test', {
    fetch: (input: RequestInfo | URL, init?: RequestInit) => app.request(input, init),
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('client API typé', () => {
  it('renvoie la réponse typée de /health', async () => {
    const api = clientFor(() => Promise.resolve());
    const health = await unwrap(await api.health.$get());
    expect(health).toEqual({ status: 'ok', db: 'ok' });
  });

  it('lève ApiClientError avec le code du contrat quand l’API échoue', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const api = clientFor(() => Promise.reject(new Error('ECONNREFUSED')));
    const error = await unwrap(await api.health.$get()).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiClientError);
    expect(error).toMatchObject({ status: 503, code: 'SERVICE_UNAVAILABLE' });
  });

  it('lève ApiClientError INTERNAL_ERROR sur une réponse hors contrat', async () => {
    const api = createApiClient('http://api.test', {
      fetch: () => Promise.resolve(new Response('<html>Bad Gateway</html>', { status: 502 })),
    });
    await expect(unwrap(await api.health.$get())).rejects.toMatchObject({
      status: 502,
      code: 'INTERNAL_ERROR',
    });
  });
});
