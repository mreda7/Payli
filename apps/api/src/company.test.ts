/**
 * `GET /company` and `PUT /company` through the Hono app, with the real migrations and Better
 * Auth on an empty Postgres (PGlite): reading, writing, validation, tenant isolation and the
 * history kept once a campaign is closed.
 */
import {
  ApiErrorBodySchema,
  CompanySchema,
  MeResponseSchema,
  ValidationIssueSchema,
  type CompanyInput,
} from '@payli/contracts';
import { schema } from '@payli/db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { createApp } from './app.ts';
import type { HasClosedCampaign } from './company.ts';
import { BASE, httpClient, sessionCookie, startTestDb, type TestDb } from './testing-db.ts';

let testDb: TestDb;
/** Answer of the campaign check, set per test. */
let campaignClosed: boolean;
const hasClosedCampaign = vi.fn<HasClosedCampaign>(() => Promise.resolve(campaignClosed));
let app: ReturnType<typeof createApp>;
let api: ReturnType<typeof httpClient>;

beforeAll(async () => {
  testDb = await startTestDb();
  app = createApp({
    auth: testDb.auth,
    db: testDb.db,
    pingDb: () => Promise.resolve(),
    hasClosedCampaign,
  });
  api = httpClient(app);
});

afterAll(async () => {
  await testDb.stop();
});

beforeEach(async () => {
  await testDb.reset();
  campaignClosed = false;
  hasClosedCampaign.mockClear();
});

const VALID_INPUT = {
  legalName: 'Boulangerie Martin SARL',
  siret: '732 829 320 00074',
  apeCode: '1071c',
  addressLine1: '12 rue de la Paix',
  postalCode: '75002',
  city: 'Paris',
  idcc: '0843',
  atMpRate: 22_100,
  firstPayrollDate: '2027-01-01',
} satisfies CompanyInput;

/** Signs up a user with its own company: its session cookie, user id and company id. */
async function tenant(email: string) {
  const cookie = sessionCookie(await api.signUp({ email }));
  const me = MeResponseSchema.parse(await (await api.get('/me', cookie)).json());
  return { cookie, ...me };
}

function getCompany(cookie?: string) {
  return api.get('/company', cookie);
}

function putCompany(body: unknown, cookie?: string) {
  return app.request(`${BASE}/company`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', ...(cookie && { cookie }) },
    body: JSON.stringify(body),
  });
}

async function companyOf(res: Response) {
  return CompanySchema.parse(await res.json());
}

async function errorOf(res: Response) {
  return ApiErrorBodySchema.parse(await res.json()).error;
}

describe('authentication', () => {
  it('answers 401 on GET and PUT without a session', async () => {
    const get = await getCompany();
    const put = await putCompany(VALID_INPUT);

    expect(get.status).toBe(401);
    expect(put.status).toBe(401);
    expect((await errorOf(put)).code).toBe('UNAUTHORIZED');
  });

  it('changes nothing on a PUT without a session', async () => {
    const alice = await tenant('alice@example.fr');

    await putCompany(VALID_INPUT);

    expect((await companyOf(await getCompany(alice.cookie))).siret).toBeNull();
  });

  it('answers 401 with an unknown session cookie', async () => {
    const res = await getCompany('__Secure-better-auth.session_token=forged.value');

    expect(res.status).toBe(401);
  });
});

describe('GET /company', () => {
  it('returns the empty company created at sign-up, not onboarded yet', async () => {
    const alice = await tenant('alice@example.fr');

    const res = await getCompany(alice.cookie);

    expect(res.status).toBe(200);
    expect(await companyOf(res)).toEqual({
      id: alice.companyId,
      legalName: null,
      siret: null,
      apeCode: null,
      addressLine1: null,
      addressLine2: null,
      postalCode: null,
      city: null,
      idcc: null,
      atMpRate: null,
      headcountOverride: null,
      headcount: 0,
      firstPayrollDate: null,
      onboardingComplete: false,
      updatedAt: expect.any(String) as string,
    });
  });
});

describe('PUT /company', () => {
  it('saves the normalized legal data and returns the complete company', async () => {
    const alice = await tenant('alice@example.fr');

    const res = await putCompany(VALID_INPUT, alice.cookie);

    expect(res.status).toBe(200);
    const company = await companyOf(res);
    expect(company).toMatchObject({
      id: alice.companyId,
      legalName: 'Boulangerie Martin SARL',
      siret: '73282932000074',
      apeCode: '1071C',
      addressLine2: null,
      idcc: '0843',
      atMpRate: 22_100,
      headcountOverride: null,
      headcount: 0,
      firstPayrollDate: '2027-01-01',
      onboardingComplete: true,
    });
    expect(await companyOf(await getCompany(alice.cookie))).toEqual(company);
  });

  it('reports a company without a legal name as incomplete, every other field filled', async () => {
    const alice = await tenant('alice@example.fr');
    await putCompany(VALID_INPUT, alice.cookie);
    await testDb.db
      .update(schema.companies)
      .set({ legalName: null })
      .where(eq(schema.companies.id, alice.companyId));

    const company = await companyOf(await getCompany(alice.cookie));

    expect(company).toMatchObject({ legalName: null, onboardingComplete: false });
  });

  it('stores the AT/MP rate as an exact percentage', async () => {
    const alice = await tenant('alice@example.fr');

    await putCompany({ ...VALID_INPUT, atMpRate: 22_100 }, alice.cookie);

    const [row] = await testDb.db
      .select({ atMpRate: schema.companies.atMpRate })
      .from(schema.companies)
      .where(eq(schema.companies.id, alice.companyId));
    expect(row?.atMpRate).toBe('2.2100');
  });

  it.each([0, 1, 1_000_000])('round-trips the AT/MP rate bound %i', async (atMpRate) => {
    const alice = await tenant('alice@example.fr');

    const res = await putCompany({ ...VALID_INPUT, atMpRate }, alice.cookie);

    expect(res.status).toBe(200);
    expect((await companyOf(await getCompany(alice.cookie))).atMpRate).toBe(atMpRate);
  });

  it('uses the headcount override, zero included, as the headcount', async () => {
    const alice = await tenant('alice@example.fr');

    const twelve = await companyOf(
      await putCompany({ ...VALID_INPUT, headcountOverride: 12 }, alice.cookie),
    );
    const zero = await companyOf(
      await putCompany({ ...VALID_INPUT, headcountOverride: 0 }, alice.cookie),
    );

    expect(twelve).toMatchObject({ headcountOverride: 12, headcount: 12 });
    expect(zero).toMatchObject({ headcountOverride: 0, headcount: 0 });
  });

  it('clears the optional fields when they are left out', async () => {
    const alice = await tenant('alice@example.fr');
    await putCompany(
      { ...VALID_INPUT, addressLine2: 'Bâtiment B', headcountOverride: 3 },
      alice.cookie,
    );

    const withoutIdcc: CompanyInput = { ...VALID_INPUT };
    delete withoutIdcc.idcc;
    const company = await companyOf(await putCompany(withoutIdcc, alice.cookie));

    expect(company).toMatchObject({ addressLine2: null, idcc: null, headcountOverride: null });
  });

  it('answers 400 field by field and changes nothing on an invalid body', async () => {
    const alice = await tenant('alice@example.fr');

    const res = await putCompany(
      { ...VALID_INPUT, siret: '73282932000075', postalCode: '7500', atMpRate: 1_000_001 },
      alice.cookie,
    );

    expect(res.status).toBe(400);
    const error = await errorOf(res);
    expect(error.code).toBe('VALIDATION_ERROR');
    const issues = z.array(ValidationIssueSchema).parse(error.details);
    expect(issues.map(({ path, code }) => ({ path, code }))).toEqual(
      expect.arrayContaining([
        { path: ['siret'], code: 'custom' },
        { path: ['postalCode'], code: 'invalid_format' },
        { path: ['atMpRate'], code: 'too_big' },
      ]),
    );
    expect((await companyOf(await getCompany(alice.cookie))).siret).toBeNull();
  });

  it.each([
    ['a SIRET with letters', { siret: '7328293200007A' }, 'siret', 'invalid_format'],
    ['a SIRET too short', { siret: '7328293200007' }, 'siret', 'invalid_format'],
    ['a malformed APE code', { apeCode: '62.01Z' }, 'apeCode', 'invalid_format'],
    ['an IDCC of 3 digits', { idcc: '843' }, 'idcc', 'invalid_format'],
    ['a rate sent as a string', { atMpRate: '2.21' }, 'atMpRate', 'invalid_type'],
    ['a missing city', { city: undefined }, 'city', 'invalid_type'],
  ])('answers 400 on %s', async (_case, patch, field, code) => {
    const alice = await tenant('alice@example.fr');

    const res = await putCompany({ ...VALID_INPUT, ...patch }, alice.cookie);

    expect(res.status).toBe(400);
    const issues = z.array(ValidationIssueSchema).parse((await errorOf(res)).details);
    expect(issues.map(({ path, code }) => ({ path, code }))).toEqual([{ path: [field], code }]);
  });

  it('answers 400 on a body that is not JSON', async () => {
    const alice = await tenant('alice@example.fr');

    const res = await app.request(`${BASE}/company`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', cookie: alice.cookie },
      body: '{',
    });

    expect(res.status).toBe(400);
  });

  it('answers 409 when another company already has the SIRET', async () => {
    const alice = await tenant('alice@example.fr');
    const bob = await tenant('bob@example.fr');
    await putCompany(VALID_INPUT, alice.cookie);

    const res = await putCompany({ ...VALID_INPUT, legalName: 'Bob SARL' }, bob.cookie);

    expect(res.status).toBe(409);
    expect(await errorOf(res)).toMatchObject({ code: 'CONFLICT', details: { field: 'siret' } });
    expect((await companyOf(await getCompany(bob.cookie))).siret).toBeNull();
  });

  it('lets a company save its own SIRET again', async () => {
    const alice = await tenant('alice@example.fr');
    await putCompany(VALID_INPUT, alice.cookie);

    const res = await putCompany({ ...VALID_INPUT, city: 'Lyon' }, alice.cookie);

    expect(res.status).toBe(200);
    expect((await companyOf(res)).city).toBe('Lyon');
  });
});

describe('tenant isolation', () => {
  it("reads and writes the session's company only", async () => {
    const alice = await tenant('alice@example.fr');
    const bob = await tenant('bob@example.fr');

    await putCompany(VALID_INPUT, alice.cookie);
    const bobCompany = await companyOf(await getCompany(bob.cookie));

    expect(bobCompany).toMatchObject({ id: bob.companyId, legalName: null, siret: null });
  });

  it("never changes the other company's data, either way", async () => {
    const alice = await tenant('alice@example.fr');
    const bob = await tenant('bob@example.fr');
    const aliceSaved = await companyOf(await putCompany(VALID_INPUT, alice.cookie));

    const bobSaved = await companyOf(
      await putCompany(
        { ...VALID_INPUT, legalName: 'Bob SARL', siret: '44306184100047', city: 'Lyon' },
        bob.cookie,
      ),
    );

    expect(await companyOf(await getCompany(alice.cookie))).toEqual(aliceSaved);
    expect(await companyOf(await getCompany(bob.cookie))).toEqual(bobSaved);
    expect(bobSaved).toMatchObject({ id: bob.companyId, legalName: 'Bob SARL', city: 'Lyon' });
  });

  it('ignores a company id sent in the body, a header or the query', async () => {
    const alice = await tenant('alice@example.fr');
    const bob = await tenant('bob@example.fr');

    const res = await app.request(`${BASE}/company?companyId=${bob.companyId}`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        cookie: alice.cookie,
        'x-company-id': bob.companyId,
      },
      body: JSON.stringify({ ...VALID_INPUT, id: bob.companyId, companyId: bob.companyId }),
    });

    expect((await companyOf(res)).id).toBe(alice.companyId);
    expect(await companyOf(await getCompany(bob.cookie))).toMatchObject({
      legalName: null,
      siret: null,
    });
  });
});

describe('history once a campaign is closed', () => {
  async function historyOf(companyId: string) {
    return testDb.db
      .select()
      .from(schema.companyHistory)
      .where(eq(schema.companyHistory.companyId, companyId));
  }

  it('records nothing while no campaign is closed', async () => {
    const alice = await tenant('alice@example.fr');

    await putCompany(VALID_INPUT, alice.cookie);

    expect(hasClosedCampaign).toHaveBeenCalledWith(expect.anything(), alice.companyId);
    expect(await historyOf(alice.companyId)).toEqual([]);
  });

  it('records the company as it was before each change, with who changed it', async () => {
    const alice = await tenant('alice@example.fr');
    const bob = await tenant('bob@example.fr');
    await putCompany(VALID_INPUT, alice.cookie);
    campaignClosed = true;

    const res = await putCompany({ ...VALID_INPUT, city: 'Lyon' }, alice.cookie);

    expect(res.status).toBe(200);
    expect((await companyOf(res)).city).toBe('Lyon');
    const history = await historyOf(alice.companyId);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      companyId: alice.companyId,
      changedBy: alice.userId,
      previous: {
        id: alice.companyId,
        city: 'Paris',
        siret: '73282932000074',
        atMpRate: '2.2100',
      },
    });
    expect(await historyOf(bob.companyId)).toEqual([]);
  });

  it('records nothing when the change is refused', async () => {
    const alice = await tenant('alice@example.fr');
    const bob = await tenant('bob@example.fr');
    await putCompany(VALID_INPUT, alice.cookie);
    campaignClosed = true;

    const res = await putCompany(VALID_INPUT, bob.cookie);

    expect(res.status).toBe(409);
    expect(await historyOf(bob.companyId)).toEqual([]);
  });
});

describe('headcount computed from the active employees', () => {
  /** Inserts an employee of the company, archived when `archived` is set; NIRs stay distinct. */
  let nirSequence = 0;
  async function insertEmployee(companyId: string, { archived = false } = {}) {
    nirSequence += 1;
    await testDb.db.insert(schema.employees).values({
      companyId,
      lastName: 'Martin',
      firstName: 'Alice',
      nir: `2841275108${String(nirSequence).padStart(5, '0')}`,
      birthDate: '1984-12-01',
      addressLine1: '12 rue de la Paix',
      postalCode: '75002',
      city: 'Paris',
      jobTitle: 'Boulangère',
      status: 'non_cadre',
      contractType: 'CDI',
      hireDate: '2026-01-05',
      baseSalaryCents: 182_500,
      archivedAt: archived ? new Date('2026-06-01T00:00:00Z') : null,
    });
  }

  it('is zero without any employee', async () => {
    const alice = await tenant('alice@example.fr');

    expect((await companyOf(await getCompany(alice.cookie))).headcount).toBe(0);
  });

  it('counts the active employees only, on GET and PUT', async () => {
    const alice = await tenant('alice@example.fr');
    await insertEmployee(alice.companyId);
    await insertEmployee(alice.companyId);
    await insertEmployee(alice.companyId, { archived: true });

    const read = await companyOf(await getCompany(alice.cookie));
    const written = await companyOf(await putCompany(VALID_INPUT, alice.cookie));

    expect(read).toMatchObject({ headcountOverride: null, headcount: 2 });
    expect(written).toMatchObject({ headcountOverride: null, headcount: 2 });
  });

  it("never counts another company's employees", async () => {
    const alice = await tenant('alice@example.fr');
    const bob = await tenant('bob@example.fr');
    await insertEmployee(alice.companyId);
    await insertEmployee(bob.companyId);
    await insertEmployee(bob.companyId);

    expect((await companyOf(await getCompany(alice.cookie))).headcount).toBe(1);
    expect((await companyOf(await getCompany(bob.cookie))).headcount).toBe(2);
  });

  it('gives way to the headcount override, zero included', async () => {
    const alice = await tenant('alice@example.fr');
    await insertEmployee(alice.companyId);
    await insertEmployee(alice.companyId);

    const zero = await companyOf(
      await putCompany({ ...VALID_INPUT, headcountOverride: 0 }, alice.cookie),
    );
    const five = await companyOf(
      await putCompany({ ...VALID_INPUT, headcountOverride: 5 }, alice.cookie),
    );

    expect(zero).toMatchObject({ headcountOverride: 0, headcount: 0 });
    expect(five).toMatchObject({ headcountOverride: 5, headcount: 5 });
    expect(await companyOf(await getCompany(alice.cookie))).toMatchObject({
      headcountOverride: 5,
      headcount: 5,
    });
  });
});
