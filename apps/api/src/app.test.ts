import { ApiErrorBodySchema, HealthResponseSchema, ValidationIssueSchema } from '@payli/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { createApp } from './app.ts';
import { offlineAuth, offlineDb } from './testing.ts';
import { validate } from './validation.ts';

const ok = () => Promise.resolve();
const auth = offlineAuth();
const db = offlineDb();

afterEach(() => {
  vi.restoreAllMocks();
});

function silenceConsoleError() {
  return vi.spyOn(console, 'error').mockImplementation(() => undefined);
}

describe('GET /health', () => {
  it('renvoie 200 quand la base répond', async () => {
    const pingDb = vi.fn(ok);
    const res = await createApp({ auth, db, pingDb }).request('/health');
    expect(res.status).toBe(200);
    expect(HealthResponseSchema.parse(await res.json())).toEqual({ status: 'ok', db: 'ok' });
    expect(pingDb).toHaveBeenCalledOnce();
  });

  it('renvoie 503 au format d’erreur quand la base échoue', async () => {
    const logged = silenceConsoleError();
    const app = createApp({ auth, db, pingDb: () => Promise.reject(new Error('ECONNREFUSED')) });
    const res = await app.request('/health');
    expect(res.status).toBe(503);
    expect(ApiErrorBodySchema.parse(await res.json()).error.code).toBe('SERVICE_UNAVAILABLE');
    expect(logged).toHaveBeenCalled();
  });

  it('renvoie 503 quand la base ne répond pas à temps', async () => {
    silenceConsoleError();
    const app = createApp({
      auth,
      db,
      pingDb: () => new Promise(() => undefined),
      healthTimeoutMs: 10,
    });
    const res = await app.request('/health');
    expect(res.status).toBe(503);
  });
});

describe('gestion des erreurs', () => {
  it('renvoie 404 au format d’erreur pour une route inconnue', async () => {
    const res = await createApp({ auth, db, pingDb: ok }).request('/inconnue');
    expect(res.status).toBe(404);
    expect(ApiErrorBodySchema.parse(await res.json()).error).toEqual({
      code: 'NOT_FOUND',
      message: 'Route introuvable : GET /inconnue',
    });
  });

  it('renvoie 500 sans exposer le message d’une erreur inattendue', async () => {
    const logged = silenceConsoleError();
    const app = createApp({ auth, db, pingDb: ok });
    app.get('/boom', () => {
      throw new Error('secret interne');
    });
    const res = await app.request('/boom');
    expect(res.status).toBe(500);
    const body = ApiErrorBodySchema.parse(await res.json());
    expect(body.error).toEqual({ code: 'INTERNAL_ERROR', message: 'Erreur interne du serveur' });
    expect(JSON.stringify(body)).not.toContain('secret');
    expect(logged).toHaveBeenCalledOnce();
  });
});

describe('validation Zod', () => {
  const schema = z.object({ name: z.string().min(1), headcount: z.int().min(1) });

  function appWithRoute() {
    const app = createApp({ auth, db, pingDb: ok });
    return app.post('/echo', validate('json', schema), (c) => c.json(c.req.valid('json'), 200));
  }

  function post(body: string) {
    return appWithRoute().request('/echo', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    });
  }

  it('laisse passer une entrée valide, typée', async () => {
    const res = await post(JSON.stringify({ name: 'Boulangerie', headcount: 3 }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ name: 'Boulangerie', headcount: 3 });
  });

  it('renvoie 400 avec le chemin et le code Zod de chaque champ', async () => {
    const res = await post(JSON.stringify({ name: '', headcount: 'trois' }));
    expect(res.status).toBe(400);
    const { error } = ApiErrorBodySchema.parse(await res.json());
    expect(error.code).toBe('VALIDATION_ERROR');
    const details = z.array(ValidationIssueSchema);
    const issues = details.parse(error.details);
    expect(issues.map((issue) => issue.path)).toEqual([['name'], ['headcount']]);
    expect(issues.map((issue) => issue.code)).toEqual(['too_small', 'invalid_type']);
  });

  it('renvoie 400 VALIDATION_ERROR pour un JSON mal formé', async () => {
    const res = await post('{ pas du json');
    expect(res.status).toBe(400);
    expect(ApiErrorBodySchema.parse(await res.json()).error.code).toBe('VALIDATION_ERROR');
  });
});
