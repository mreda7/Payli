/**
 * Transactional email: Scaleway TEM (fr-par) in deployed environments, JSON files in an outbox
 * directory in development and E2E tests, and the user-facing texts of the auth emails.
 */
import { randomUUID } from 'node:crypto';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface EmailSender {
  send(message: EmailMessage): Promise<void>;
}

export interface ScalewayEmailConfig {
  /** Secret key of an IAM API key limited to Transactional Email. */
  secretKey: string;
  projectId: string;
  /** Sender: an address of a domain verified in TEM. */
  from: { email: string; name?: string | undefined };
  region?: string;
  fetch?: typeof globalThis.fetch;
}

/** Sends through the Scaleway Transactional Email API. */
export function scalewayEmailSender({
  secretKey,
  projectId,
  from,
  region = 'fr-par',
  fetch = globalThis.fetch,
}: ScalewayEmailConfig): EmailSender {
  const url = `https://api.scaleway.com/transactional-email/v1alpha1/regions/${region}/emails`;
  return {
    async send({ to, subject, text }) {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'X-Auth-Token': secretKey, 'content-type': 'application/json' },
        body: JSON.stringify({ from, to: [{ email: to }], subject, text, project_id: projectId }),
      });
      // Status only: the recipient and the message (with its token) must never reach Sentry.
      if (!res.ok) throw new Error(`Scaleway TEM refused the email: HTTP ${String(res.status)}`);
    },
  };
}

/**
 * Writes each message as `<Date.now()>-<uuid>.json` (`{ to, subject, text }`) in `dir`, for
 * development and the E2E tests, which read the newest file sent to an address.
 */
export function outboxEmailSender(dir: string): EmailSender {
  return {
    async send(message) {
      await mkdir(dir, { recursive: true });
      const file = join(dir, `${String(Date.now())}-${randomUUID()}.json`);
      const { to, subject, text } = message;
      // Written aside then renamed: a reader never sees a half-written `.json` file.
      await writeFile(`${file}.tmp`, JSON.stringify({ to, subject, text }, null, 2));
      await rename(`${file}.tmp`, file);
      process.stdout.write(`Email written to ${file}\n`);
    },
  };
}

/** Keeps the messages in memory, for Vitest. */
export function memoryEmailSender(): EmailSender & { messages: EmailMessage[] } {
  const messages: EmailMessage[] = [];
  return {
    messages,
    send: (message) => {
      messages.push(message);
      return Promise.resolve();
    },
  };
}

/** Link to the web app's verification page, which calls `GET /api/auth/verify-email`. */
export function verificationLink(webUrl: string, token: string): string {
  return `${webUrl.replace(/\/+$/, '')}/verify-email?token=${encodeURIComponent(token)}`;
}

export function verificationEmail(to: string, link: string): EmailMessage {
  return {
    to,
    subject: 'Confirme ton adresse e-mail Payli',
    text: [
      'Bonjour,',
      '',
      'Pour activer ton compte Payli, clique sur ce lien :',
      link,
      '',
      'Ce lien expire dans 1 heure.',
      '',
      "Si tu n'as pas créé de compte Payli, ignore cet e-mail.",
    ].join('\n'),
  };
}

export function existingAccountEmail(to: string, webUrl: string): EmailMessage {
  return {
    to,
    subject: "Tentative d'inscription avec ton adresse e-mail",
    text: [
      'Bonjour,',
      '',
      "Quelqu'un (peut-être toi) a essayé de créer un compte Payli avec cette adresse e-mail.",
      'Tu as déjà un compte : connecte-toi sur',
      `${webUrl.replace(/\/+$/, '')}/login`,
      '',
      "Si ton adresse n'est pas encore confirmée, la connexion t'enverra un nouveau lien.",
      '',
      "Si ce n'était pas toi, ignore cet e-mail : ton compte n'a pas changé.",
    ].join('\n'),
  };
}
