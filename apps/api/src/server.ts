import { serve } from '@hono/node-server';
import { createDb } from '@payli/db';

import { createApp } from './app.ts';

const port = Number(process.env['PORT'] ?? 3001);
const database = createDb();
const app = createApp({ pingDb: database.ping });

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
