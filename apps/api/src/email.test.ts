/** Email senders: the Scaleway TEM request, and the outbox files read by the E2E tests. */
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { outboxEmailSender, scalewayEmailSender } from './email.ts';

const message = {
  to: 'alice@example.fr',
  subject: 'Confirme ton adresse e-mail Payli',
  text: 'http://localhost:3000/verify-email?token=secret-token',
};

describe('scalewayEmailSender', () => {
  it('posts the email to the TEM API of the region, authenticated by the secret key', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() =>
      Promise.resolve(new Response('{}', { status: 200 })),
    );
    const sender = scalewayEmailSender({
      secretKey: 'scw-secret',
      projectId: 'project-1',
      from: { email: 'noreply@payli.fr', name: 'Payli' },
      fetch,
    });

    await sender.send(message);

    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url).toBe('https://api.scaleway.com/transactional-email/v1alpha1/regions/fr-par/emails');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({
      'X-Auth-Token': 'scw-secret',
      'content-type': 'application/json',
    });
    expect(JSON.parse(init?.body as string)).toEqual({
      from: { email: 'noreply@payli.fr', name: 'Payli' },
      to: [{ email: 'alice@example.fr' }],
      subject: message.subject,
      text: message.text,
      project_id: 'project-1',
    });
  });

  it('throws on a non-2xx answer, with the status and no personal data', async () => {
    const sender = scalewayEmailSender({
      secretKey: 'scw-secret',
      projectId: 'project-1',
      from: { email: 'noreply@payli.fr' },
      fetch: () => Promise.resolve(new Response('quota exceeded', { status: 429 })),
    });

    const error = await sender.send(message).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(Error);
    const text = (error as Error).message;
    expect(text).toContain('429');
    expect(text).not.toContain('alice');
    expect(text).not.toContain('secret');
  });
});

describe('outboxEmailSender', () => {
  it('writes each message as a JSON file in the directory, created if missing', async () => {
    const root = await mkdtemp(join(tmpdir(), 'payli-outbox-test-'));
    const dir = join(root, 'nested');
    const write = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    try {
      await outboxEmailSender(dir).send(message);

      const files = await readdir(dir);
      expect(files).toHaveLength(1);
      expect(files[0]).toMatch(/^\d+-[0-9a-f-]{36}\.json$/);
      const file = join(dir, files[0] ?? '');
      expect(JSON.parse(await readFile(file, 'utf8'))).toEqual(message);
      expect(write).toHaveBeenCalledWith(`Email written to ${file}\n`);
    } finally {
      write.mockRestore();
      await rm(root, { recursive: true, force: true });
    }
  });
});
