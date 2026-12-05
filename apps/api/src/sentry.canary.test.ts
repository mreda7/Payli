/**
 * Canary test: fake payroll data goes through the real Sentry SDK and a real HTTP server,
 * and must not appear in anything sent to Sentry. It covers what the filter guarantees:
 * every structured surface (query string, headers, body, extra, console breadcrumbs,
 * custom span attributes, custom tags and contexts) and, in free text, NIRs and emails. Amounts written in a
 * message are only masked on a best-effort basis: payroll data never goes into messages.
 */
import { serve } from '@hono/node-server';
import { sentryOptions } from '@payli/observability';
import * as Sentry from '@sentry/hono/node';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect, it } from 'vitest';

const NIR = '185057800608436';
const EMAIL = 'canary.jean@exemple.fr';
const AMOUNT = '7319468';
const SESSION = 'session-canary-7f3a';

const sent: string[] = [];

beforeAll(() => {
  const options = sentryOptions({
    dsn: 'https://k@o1.ingest.de.sentry.io/1',
    tracesSampleRate: '1',
  });
  if (!options) throw new Error('Sentry options expected');
  Sentry.init({
    ...options,
    transport: () => ({
      send: (envelope) => {
        sent.push(JSON.stringify(envelope));
        return Promise.resolve({});
      },
      flush: () => Promise.resolve(true),
    }),
  });
});

afterAll(async () => {
  await Sentry.close();
});

it('sends no fake payroll data to Sentry', async () => {
  // Imported after init, as in production where instrument.ts is loaded first.
  const { createApp } = await import('./app.ts');
  const { offlineAuth, offlineDb } = await import('./testing.ts');
  const app = createApp({
    auth: offlineAuth(),
    db: offlineDb(),
    pingDb: () => Promise.reject(new Error(`NIR ${NIR} refusé pour ${EMAIL}`)),
  });
  const server = serve({ fetch: app.fetch, port: 0 });
  const { port } = server.address() as AddressInfo;
  try {
    const response = await fetch(
      `http://localhost:${String(port)}/health?net=${AMOUNT}&email=${EMAIL}`,
      { headers: { cookie: `session=${SESSION}`, 'x-payroll': `net ${AMOUNT}` } },
    );
    expect(response.status).toBe(503);
  } finally {
    server.close();
  }

  // A second request with a bare query value.
  const bare = serve({ fetch: app.fetch, port: 0 });
  try {
    await fetch(
      `http://localhost:${String((bare.address() as AddressInfo).port)}/health?${AMOUNT}`,
    );
  } finally {
    bare.close();
  }

  Sentry.setTag('payrollRun', AMOUNT);
  Sentry.setContext('payroll', { net: AMOUNT });
  Sentry.addBreadcrumb({ category: 'console', message: `salaire ${AMOUNT} pour ${EMAIL}` });
  Sentry.startSpan(
    { name: 'payroll.recompute', attributes: { 'payroll.netCents': Number(AMOUNT) } },
    () => undefined,
  );
  Sentry.captureException(new Error('recalcul impossible'), { extra: { salary: AMOUNT } });
  await Sentry.flush(2_000);

  const payload = sent.join('\n');
  // The 503 error and the spans were really sent, masked.
  expect(payload).toContain('[nir]');
  expect(payload).toContain('recalcul impossible');
  expect(payload).toContain('payroll.recompute');
  for (const canary of [NIR, EMAIL, AMOUNT, SESSION]) {
    expect(payload).not.toContain(canary);
  }
});
