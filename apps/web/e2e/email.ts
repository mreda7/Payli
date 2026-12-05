/**
 * Emails sent by the E2E API, read from its outbox directory (one `{ to, subject, text }` JSON
 * file per email, named `<Date.now()>-<uuid>.json`).
 */
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { expect } from '@playwright/test';

import { EMAIL_OUTBOX_DIR } from './env';

export interface SentEmail {
  to: string;
  subject: string;
  text: string;
}

const VERIFICATION_LINK = /https?:\/\/\S+\/verify-email\?token=\S+/;

/** Emails sent to `to`, oldest first. Sending is not awaited by the API: poll on the result. */
export async function emailsTo(to: string): Promise<SentEmail[]> {
  // Only finished messages: the API writes `<name>.json.tmp`, then renames it.
  const files = (await readdir(EMAIL_OUTBOX_DIR).catch(() => [])).filter((file) =>
    file.endsWith('.json'),
  );
  // Names start with Date.now(): a numeric sort keeps them in sending order.
  files.sort((a, b) => Number.parseInt(a, 10) - Number.parseInt(b, 10));
  const emails = await Promise.all(
    files.map(
      async (file) => JSON.parse(await readFile(join(EMAIL_OUTBOX_DIR, file), 'utf8')) as SentEmail,
    ),
  );
  return emails.filter((email) => email.to === to.toLowerCase());
}

/** The verification link of the `count`-th email sent to `to` (1 = the first one). */
export async function verificationLink(to: string, count = 1): Promise<string> {
  await expect.poll(async () => (await emailsTo(to)).length).toBeGreaterThanOrEqual(count);
  const email = (await emailsTo(to))[count - 1];
  const link = email?.text.match(VERIFICATION_LINK)?.[0];
  if (!link) throw new Error(`Email ${String(count)} to ${to} has no verification link`);
  return link;
}
