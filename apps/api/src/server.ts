import { serve } from '@hono/node-server';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDb } from '@payli/db';

import { createApp } from './app.ts';
import { createAuth } from './auth.ts';
import { outboxEmailSender, scalewayEmailSender, type EmailSender } from './email.ts';

const secret = process.env['BETTER_AUTH_SECRET'] ?? '';
if (secret.length < 32) {
  throw new Error('BETTER_AUTH_SECRET must be at least 32 characters: openssl rand -base64 32');
}

const production = process.env['NODE_ENV'] === 'production';

/** Scaleway TEM when configured; JSON files in an outbox directory outside production. */
function emailSender(): EmailSender {
  const secretKey = process.env['SCW_TEM_SECRET_KEY'];
  if (secretKey) {
    const projectId = process.env['SCW_TEM_PROJECT_ID'];
    const email = process.env['EMAIL_FROM'];
    if (!projectId || !email) {
      throw new Error('SCW_TEM_SECRET_KEY requires SCW_TEM_PROJECT_ID and EMAIL_FROM');
    }
    const name = process.env['EMAIL_FROM_NAME'] || 'Payli';
    return scalewayEmailSender({ secretKey, projectId, from: { email, name } });
  }
  if (production) {
    throw new Error('SCW_TEM_SECRET_KEY is required in production: sign-up sends an email');
  }
  return outboxEmailSender(process.env['EMAIL_OUTBOX_DIR'] || join(tmpdir(), 'payli-email-outbox'));
}

const webUrl = process.env['WEB_URL'] || (production ? '' : 'http://localhost:3000');
if (!webUrl) throw new Error('WEB_URL is required in production: the emails link to the web app');

const port = Number(process.env['PORT'] ?? 3001);
const database = createDb();
const auth = createAuth({
  db: database.db,
  secret,
  baseURL: process.env['BETTER_AUTH_URL'],
  emailSender: emailSender(),
  webUrl,
});
const app = createApp({ auth, pingDb: database.ping });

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
