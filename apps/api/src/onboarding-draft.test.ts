/**
 * `GET` and `PUT /company/onboarding-draft` through the Hono app, with the real migrations and
 * Better Auth on an empty Postgres (PGlite): saving, reading back, validation, deletion by a
 * successful `PUT /company`, and tenant isolation.
 */
import {
  ApiErrorBodySchema,
  MeResponseSchema,
  OnboardingDraftResponseSchema,
  SavedOnboardingDraftSchema,
  type CompanyInput,
  type OnboardingDraft,
} from '@payli/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from './app.ts';
import { BASE, httpClient, sessionCookie, startTestDb, type TestDb } from './testing-db.ts';

let testDb: TestDb;
let app: ReturnType<typeof createApp>;
let api: ReturnType<typeof httpClient>;

beforeAll(async () => {
  testDb = await startTestDb();
  app = createApp({ auth: testDb.auth, db: testDb.db, pingDb: () => Promise.resolve() });
  api = httpClient(app);
});

afterAll(async () => {
  await testDb.stop();
});

beforeEach(async () => {
  await testDb.reset();
});

/** Half typed: a short SIRET and empty fields are fine in a draft. */
const DRAFT = {
  step: 'address',
  values: {
    legalName: 'Boulangerie Martin',
    siret: '732 829',
    apeCode: '1071C',
    addressLine1: '',
    addressLine2: '',
    postalCode: '',
    city: '',
    idcc: '',
    atMpRate: '',
    firstPayrollDate: '',
  },
  prefilled: ['legalName', 'apeCode'],
  idccChoices: ['0843', '1747'],
  partial: false,
} satisfies OnboardingDraft;

const VALID_COMPANY = {
  legalName: 'Boulangerie Martin SARL',
  siret: '73282932000074',
  apeCode: '1071C',
  addressLine1: '12 rue de la Paix',
  postalCode: '75002',
  city: 'Paris',
  atMpRate: 22_100,
  firstPayrollDate: '2027-01-01',
} satisfies CompanyInput;

async function tenant(email: string, companyName: string) {
  const cookie = sessionCookie(await api.signUp({ email, companyName }));
  const me = MeResponseSchema.parse(await (await api.get('/me', cookie)).json());
  return { cookie, ...me };
}

function put(path: string, body: unknown, cookie?: string, headers: Record<string, string> = {}) {
  return app.request(`${BASE}${path}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', ...(cookie && { cookie }), ...headers },
    body: JSON.stringify(body),
  });
}

async function getDraft(cookie: string) {
  const res = await api.get('/company/onboarding-draft', cookie);
  expect(res.status).toBe(200);
  return OnboardingDraftResponseSchema.parse(await res.json());
}

describe('authentication', () => {
  it('answers 401 on GET and PUT without a session', async () => {
    const get = await api.get('/company/onboarding-draft');
    const res = await put('/company/onboarding-draft', DRAFT);

    expect(get.status).toBe(401);
    expect(res.status).toBe(401);
  });
});

describe('GET /company/onboarding-draft', () => {
  it('returns null when the company has no draft', async () => {
    const alice = await tenant('alice@example.fr', 'Boulangerie Martin');

    expect(await getDraft(alice.cookie)).toBeNull();
  });
});

describe('PUT /company/onboarding-draft', () => {
  it('saves the draft as typed and returns it, then GET reads it back', async () => {
    const alice = await tenant('alice@example.fr', 'Boulangerie Martin');

    const res = await put('/company/onboarding-draft', DRAFT, alice.cookie);

    expect(res.status).toBe(200);
    const saved = SavedOnboardingDraftSchema.parse(await res.json());
    expect(saved).toEqual({ ...DRAFT, updatedAt: expect.any(String) as string });
    expect(await getDraft(alice.cookie)).toEqual(saved);
  });

  it('replaces the previous draft', async () => {
    const alice = await tenant('alice@example.fr', 'Boulangerie Martin');
    await put('/company/onboarding-draft', DRAFT, alice.cookie);

    const next = { ...DRAFT, step: 'payroll', values: { ...DRAFT.values, city: 'Paris' } };
    const res = await put('/company/onboarding-draft', next, alice.cookie);

    expect(res.status).toBe(200);
    expect(await getDraft(alice.cookie)).toMatchObject({
      step: 'payroll',
      values: { city: 'Paris' },
    });
  });

  it('answers 400 on a value too long and keeps the previous draft', async () => {
    const alice = await tenant('alice@example.fr', 'Boulangerie Martin');
    await put('/company/onboarding-draft', DRAFT, alice.cookie);

    const tooLong = { ...DRAFT, values: { ...DRAFT.values, legalName: 'x'.repeat(201) } };
    const res = await put('/company/onboarding-draft', tooLong, alice.cookie);

    expect(res.status).toBe(400);
    const { error } = ApiErrorBodySchema.parse(await res.json());
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.details).toEqual([
      expect.objectContaining({ path: ['values', 'legalName'], code: 'too_big' }),
    ]);
    // The rejected value is never echoed back.
    expect(JSON.stringify(error)).not.toContain('xxxx');
    expect(await getDraft(alice.cookie)).toMatchObject({
      values: { legalName: 'Boulangerie Martin' },
    });
  });

  it('answers 400 on an unknown step', async () => {
    const alice = await tenant('alice@example.fr', 'Boulangerie Martin');

    const res = await put('/company/onboarding-draft', { ...DRAFT, step: 'done' }, alice.cookie);

    expect(res.status).toBe(400);
    expect(await getDraft(alice.cookie)).toBeNull();
  });
});

describe('data protection', () => {
  it('logs no typed value when the draft cannot be written', async () => {
    const alice = await tenant('alice@example.fr', 'Boulangerie Martin');
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    // Makes the upsert fail inside Postgres, as an outage would.
    await testDb.sql`alter table company_onboarding_drafts rename to drafts_away`;
    try {
      const res = await put('/company/onboarding-draft', DRAFT, alice.cookie);

      expect(res.status).toBe(500);
      expect(logged).toHaveBeenCalled();
      const output = JSON.stringify(logged.mock.calls, (_key, value: unknown) =>
        value instanceof Error ? { message: value.message, cause: value.cause } : value,
      );
      expect(output).toContain('Onboarding draft write failed (42P01)');
      expect(output).not.toContain('Boulangerie');
      expect(output).not.toContain('732 829');
    } finally {
      await testDb.sql`alter table drafts_away rename to company_onboarding_drafts`;
      logged.mockRestore();
    }
  });
});

describe('PUT /company', () => {
  it('deletes the draft once the legal data is saved', async () => {
    const alice = await tenant('alice@example.fr', 'Boulangerie Martin');
    await put('/company/onboarding-draft', DRAFT, alice.cookie);

    const res = await put('/company', VALID_COMPANY, alice.cookie);

    expect(res.status).toBe(200);
    expect(await getDraft(alice.cookie)).toBeNull();
  });

  it('keeps the draft when the legal data is refused', async () => {
    const alice = await tenant('alice@example.fr', 'Boulangerie Martin');
    await put('/company/onboarding-draft', DRAFT, alice.cookie);

    const res = await put('/company', { ...VALID_COMPANY, siret: '123' }, alice.cookie);

    expect(res.status).toBe(400);
    expect(await getDraft(alice.cookie)).not.toBeNull();
  });
});

describe('tenant isolation', () => {
  it("reads and writes the session's company draft only", async () => {
    const alice = await tenant('alice@example.fr', 'Boulangerie Martin');
    const bob = await tenant('bob@example.fr', 'Bob SARL');

    await put('/company/onboarding-draft', DRAFT, alice.cookie);

    expect(await getDraft(bob.cookie)).toBeNull();
  });

  it("does not delete another company's draft on PUT /company", async () => {
    const alice = await tenant('alice@example.fr', 'Boulangerie Martin');
    const bob = await tenant('bob@example.fr', 'Bob SARL');
    await put('/company/onboarding-draft', DRAFT, bob.cookie);

    await put('/company', VALID_COMPANY, alice.cookie);

    expect(await getDraft(bob.cookie)).not.toBeNull();
  });

  it('ignores a company id sent in the body, a header or the query', async () => {
    const alice = await tenant('alice@example.fr', 'Boulangerie Martin');
    const bob = await tenant('bob@example.fr', 'Bob SARL');

    const res = await put(
      `/company/onboarding-draft?companyId=${bob.companyId}`,
      { ...DRAFT, companyId: bob.companyId },
      alice.cookie,
      { 'x-company-id': bob.companyId },
    );
    const read = await app.request(`${BASE}/company/onboarding-draft?companyId=${bob.companyId}`, {
      headers: { cookie: bob.cookie, 'x-company-id': alice.companyId },
    });

    expect(res.status).toBe(200);
    expect(await res.json()).not.toHaveProperty('companyId');
    expect(OnboardingDraftResponseSchema.parse(await read.json())).toBeNull();
    expect(await getDraft(alice.cookie)).toMatchObject({ step: 'address' });
  });
});
