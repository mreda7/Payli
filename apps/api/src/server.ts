import { serve } from '@hono/node-server';
import { createDb } from '@payli/db';

import { createApp } from './app.ts';
import { createAuth } from './auth.ts';

const secret = process.env['BETTER_AUTH_SECRET'] ?? '';
if (secret.length < 32) {
  throw new Error('BETTER_AUTH_SECRET must be at least 32 characters: openssl rand -base64 32');
}

const port = Number(process.env['PORT'] ?? 3001);
const database = createDb();
const auth = createAuth({ db: database.db, secret, baseURL: process.env['BETTER_AUTH_URL'] });
const app = createApp({ auth, db: database.db, pingDb: database.ping });

const server = serve({ fetch: app.fetch, port }, (info) => {
  process.stdout.write(`API Payli à l'écoute sur http://localhost:${String(info.port)}\n`);
});

function shutdown() {
  server.close(() => {
    void database.close().finally(() => process.exit(0));
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
