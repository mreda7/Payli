import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDb } from './client.ts';

const migrationsFolder = fileURLToPath(new URL('../migrations', import.meta.url));

describe('createDb', () => {
  it('refuse de démarrer sans DATABASE_URL', () => {
    vi.stubEnv('DATABASE_URL', '');
    expect(() => createDb()).toThrow(/DATABASE_URL manquante/);
    vi.unstubAllEnvs();
  });

  describe('sur un vrai serveur Postgres (PGlite via socket TCP)', () => {
    const pg = new PGlite();
    const server = new PGLiteSocketServer({
      db: pg,
      host: '127.0.0.1',
      port: 0,
      maxConnections: 10,
    });
    let client: ReturnType<typeof createDb>;

    beforeAll(async () => {
      await server.start();
      client = createDb(`postgres://postgres@${server.getServerConn()}/postgres`);
    });

    afterAll(async () => {
      await client.close();
      await server.stop();
      await pg.close();
    });

    it('exécute une requête via le driver postgres-js', async () => {
      const rows = await client.db.execute<{ ok: number }>(sql`select 1 as ok`);
      expect(rows[0]?.ok).toBe(1);
    });

    it('ping() résout quand la base répond', async () => {
      await expect(client.ping()).resolves.toBeUndefined();
    });
  });
});

describe('migrations', () => {
  it("s'appliquent toutes sur une base vide", async () => {
    const pg = new PGlite();
    await expect(migrate(drizzle(pg), { migrationsFolder })).resolves.toBeUndefined();
    await pg.close();
  });
});
