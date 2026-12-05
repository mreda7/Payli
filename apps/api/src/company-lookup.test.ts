/**
 * Company lookup: the directory search service with a simulated upstream (mapping, SIRET
 * search, non-public companies, timeout, upstream errors, malformed results, cache and rate
 * limit), then `GET /company/lookup` through the Hono app with real Better Auth on PGlite.
 */
import {
  ApiErrorBodySchema,
  CompanyLookupResponseSchema,
  MAX_IDCC_LIST,
  type CompanyLookupResult,
} from '@payli/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from './app.ts';
import {
  createCompanyLookup,
  parseLookupQuery,
  titleCase,
  type CompanyLookupConfig,
} from './company-lookup.ts';
import { ApiError } from './errors.ts';
import { httpClient, sessionCookie, startTestDb, type TestDb } from './testing-db.ts';

/** An establishment as the directory returns it (shape checked on 2026-12-05). */
function establishment(overrides: Record<string, unknown> = {}) {
  return {
    siret: '73282932000074',
    numero_voie: '39',
    indice_repetition: null,
    type_voie: 'RUE',
    libelle_voie: 'PASTEUR',
    complement_adresse: null,
    code_postal: '69007',
    libelle_commune: 'LYON 7E ARRONDISSEMENT',
    liste_idcc: ['0843'],
    est_siege: true,
    tranche_effectif_salarie: '11',
    statut_diffusion_etablissement: 'O',
    ...overrides,
  };
}

/** A matching establishment as the directory returns it: a combined `adresse` only. */
function matchingEstablishment(overrides: Record<string, unknown> = {}) {
  return {
    siret: '73282932000074',
    adresse: '39 RUE PASTEUR 69007 LYON 7E ARRONDISSEMENT',
    code_postal: '69007',
    libelle_commune: 'LYON 7E ARRONDISSEMENT',
    liste_idcc: ['0843'],
    est_siege: true,
    etat_administratif: 'A',
    tranche_effectif_salarie: '11',
    statut_diffusion_etablissement: 'O',
    ...overrides,
  };
}

/** A company as the directory returns it. */
function company(overrides: Record<string, unknown> = {}) {
  return {
    siren: '732829320',
    nom_complet: 'BOULANGERIE MARTIN (BM)',
    nom_raison_sociale: 'BOULANGERIE MARTIN',
    sigle: 'BM',
    activite_principale: '10.71C',
    activite_principale_naf25: '10.71Y',
    etat_administratif: 'A',
    statut_diffusion: 'O',
    siege: establishment(),
    matching_etablissements: [matchingEstablishment()],
    ...overrides,
  };
}

const EXPECTED: CompanyLookupResult = {
  siren: '732829320',
  siret: '73282932000074',
  legalName: 'BOULANGERIE MARTIN',
  apeCode: '1071C',
  apeLabel: null,
  addressLine1: '39 rue Pasteur',
  postalCode: '69007',
  city: 'Lyon 7e Arrondissement',
  idccList: ['0843'],
  isHeadOffice: true,
  employeeRange: '11',
  partial: false,
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** A lookup on a simulated directory answering `results`, and the spy on its fetch. */
function lookupWith(results: unknown[], config: CompanyLookupConfig = {}) {
  const fetchSpy = vi.fn<typeof fetch>(() => Promise.resolve(jsonResponse({ results })));
  return { lookup: createCompanyLookup({ fetch: fetchSpy, ...config }), fetchSpy };
}

/** The URL of the n-th upstream call. */
function calledUrl(fetchSpy: ReturnType<typeof vi.fn<typeof fetch>>, call = 0): URL {
  const input = fetchSpy.mock.calls[call]?.[0];
  if (input === undefined) throw new Error(`No upstream call ${String(call)}`);
  return new URL(input instanceof Request ? input.url : input);
}

async function expectApiError(promise: Promise<unknown>, status: number, code: string) {
  const error = await promise.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(ApiError);
  expect(error).toMatchObject({ status, code });
}

describe('parseLookupQuery', () => {
  it.each([
    ['732 829 320', { kind: 'siren', term: '732829320' }],
    ['732 829 320 00074', { kind: 'siret', term: '73282932000074' }],
    ['12345', { kind: 'name', term: '12345' }],
    ['Boulangerie   Martin', { kind: 'name', term: 'Boulangerie Martin' }],
    ['732829320 SARL', { kind: 'name', term: '732829320 SARL' }],
  ])('reads %j', (q, expected) => {
    expect(parseLookupQuery(q)).toEqual(expected);
  });
});

describe('titleCase', () => {
  it.each([
    ['DE LA MARNE', 'De la Marne'],
    ['MARCQ-EN-BARŒUL', 'Marcq-en-Barœul'],
    ["SAINT-JEAN-D'ANGELY", "Saint-Jean-d'Angely"],
    ['LE MANS', 'Le Mans'],
  ])('writes %s as %s', (value, expected) => {
    expect(titleCase(value)).toBe(expected);
  });
});

describe('createCompanyLookup', () => {
  it('maps a directory result to the contract', async () => {
    const { lookup, fetchSpy } = lookupWith([company()]);
    await expect(lookup.search('u1', 'boulangerie martin')).resolves.toEqual([EXPECTED]);

    const url = calledUrl(fetchSpy);
    expect(url.origin + url.pathname).toBe('https://recherche-entreprises.api.gouv.fr/search');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      q: 'boulangerie martin',
      etat_administratif: 'A',
      per_page: '8',
      minimal: 'true',
      include: 'siege,matching_etablissements',
    });
  });

  it('builds the address with its repetition index and a lowercase street type', async () => {
    const siege = establishment({
      numero_voie: '344',
      indice_repetition: 'B',
      type_voie: 'AVENUE',
      libelle_voie: 'DE LA MARNE',
    });
    const { lookup } = lookupWith([company({ siege })]);
    const [result] = await lookup.search('u1', 'martin');
    expect(result?.addressLine1).toBe('344 b avenue de la Marne');
  });

  it('searches a SIREN without its spaces and returns the head office', async () => {
    const { lookup, fetchSpy } = lookupWith([company()]);
    await lookup.search('u1', '732 829 320');
    expect(calledUrl(fetchSpy).searchParams.get('q')).toBe('732829320');
  });

  it('returns the establishment of the SIRET searched, not the head office', async () => {
    const branch = matchingEstablishment({
      siret: '73282932000124',
      adresse: 'BATIMENT B 6 PLACE DE STRASBOURG 59800 LILLE',
      code_postal: '59800',
      libelle_commune: 'LILLE',
      est_siege: false,
      liste_idcc: null,
    });
    const { lookup, fetchSpy } = lookupWith([
      company({ matching_etablissements: [matchingEstablishment(), branch] }),
    ]);
    const [result] = await lookup.search('u1', '732 829 320 00124');

    expect(calledUrl(fetchSpy).searchParams.get('q')).toBe('73282932000124');
    expect(result).toMatchObject({
      siret: '73282932000124',
      addressLine1: 'Batiment B 6 Place de Strasbourg',
      postalCode: '59800',
      city: 'Lille',
      isHeadOffice: false,
      idccList: [],
    });
  });

  it('uses the structured head-office address when the SIRET searched is the head office', async () => {
    const { lookup } = lookupWith([company()]);
    await expect(lookup.search('u1', '73282932000074')).resolves.toEqual([EXPECTED]);
  });

  it.each([
    ['SIREN', '732829320'],
    ['SIRET', '73282932000074'],
  ])('drops a ceased company found by %s, which ignores the upstream filter', async (_kind, q) => {
    const warn = vi.spyOn(console, 'warn');
    const { lookup } = lookupWith([company({ etat_administratif: 'C' })]);
    await expect(lookup.search('u1', q)).resolves.toEqual([]);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('drops a closed establishment found by SIRET', async () => {
    const warn = vi.spyOn(console, 'warn');
    const closed = matchingEstablishment({ etat_administratif: 'F', est_siege: false });
    const { lookup } = lookupWith([company({ matching_etablissements: [closed] })]);
    await expect(lookup.search('u1', '73282932000074')).resolves.toEqual([]);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('returns only the public fields of a non-public company, never the placeholder', async () => {
    const hidden = '[NON-DIFFUSIBLE]';
    const siege = establishment({
      numero_voie: hidden,
      type_voie: hidden,
      libelle_voie: hidden,
      statut_diffusion_etablissement: 'P',
    });
    const { lookup } = lookupWith([
      company({ statut_diffusion: 'P', nom_complet: hidden, nom_raison_sociale: null, siege }),
    ]);
    const results = await lookup.search('u1', 'martin');

    expect(results).toEqual([{ ...EXPECTED, legalName: null, addressLine1: null, partial: true }]);
    expect(JSON.stringify(results)).not.toContain('NON-DIFFUSIBLE');
  });

  it('drops a malformed result, logs it without the query, and keeps the others', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { lookup } = lookupWith([
      company({ siren: '12' }),
      company({ siege: null }),
      'not an object',
      company(),
    ]);
    await expect(lookup.search('u1', 'Jean Dupont')).resolves.toEqual([EXPECTED]);

    expect(warn).toHaveBeenCalledTimes(3);
    expect(JSON.stringify(warn.mock.calls)).not.toContain('Dupont');
    warn.mockRestore();
  });

  it('keeps the first IDCCs up to the contract limit instead of dropping the company', async () => {
    const idccList = Array.from({ length: MAX_IDCC_LIST + 5 }, (_, index) =>
      String(index + 1).padStart(4, '0'),
    );
    const { lookup } = lookupWith([company({ siege: establishment({ liste_idcc: idccList }) })]);
    const [result] = await lookup.search('u1', 'martin');
    expect(result?.idccList).toEqual(idccList.slice(0, MAX_IDCC_LIST));
  });

  it('leaves an APE code outside NAF rev. 2 empty instead of dropping the company', async () => {
    const { lookup } = lookupWith([company({ activite_principale: '52.4C' })]);
    const [result] = await lookup.search('u1', 'martin');
    expect(result?.apeCode).toBeNull();
  });

  it('answers 503 LOOKUP_UNAVAILABLE when the directory does not answer in time', async () => {
    const hanging = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(init.signal?.reason as Error);
          });
        }),
    );
    const lookup = createCompanyLookup({ fetch: hanging, timeoutMs: 20 });
    await expectApiError(lookup.search('u1', 'martin'), 503, 'LOOKUP_UNAVAILABLE');
  });

  it.each([
    ['its own rate limit (429)', () => jsonResponse({ erreur: 'Too many requests' }, 429)],
    ['a server error', () => jsonResponse({}, 502)],
    ['a body without results', () => jsonResponse({ unexpected: true })],
    ['a body that is not JSON', () => new Response('<html>', { status: 200 })],
  ])('answers 503 LOOKUP_UNAVAILABLE on %s', async (_label, respond) => {
    const lookup = createCompanyLookup({ fetch: () => Promise.resolve(respond()) });
    await expectApiError(lookup.search('u1', 'martin'), 503, 'LOOKUP_UNAVAILABLE');
  });

  it('answers 503 LOOKUP_UNAVAILABLE on a network error', async () => {
    const lookup = createCompanyLookup({
      fetch: () => Promise.reject(new TypeError('fetch failed')),
    });
    await expectApiError(lookup.search('u1', 'martin'), 503, 'LOOKUP_UNAVAILABLE');
  });

  it('caches an answer for 10 minutes per normalized query', async () => {
    let now = 0;
    const { lookup, fetchSpy } = lookupWith([company()], { now: () => now });
    await lookup.search('u1', 'Boulangerie Martin');
    await lookup.search('u2', 'boulangerie   MARTIN');
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    now = 10 * 60_000;
    await lookup.search('u1', 'boulangerie martin');
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('drops the least recently used query once the cache is full', async () => {
    const { lookup, fetchSpy } = lookupWith([company()], { cacheMaxEntries: 2 });
    await lookup.search('u1', 'aaa');
    await lookup.search('u1', 'bbb');
    await lookup.search('u1', 'aaa'); // cached, now the most recent
    await lookup.search('u1', 'ccc'); // evicts bbb
    await lookup.search('u1', 'aaa');
    expect(fetchSpy).toHaveBeenCalledTimes(3);
    await lookup.search('u1', 'bbb');
    expect(fetchSpy).toHaveBeenCalledTimes(4);
  });

  it('does not cache a failure', async () => {
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({}, 502))
      .mockResolvedValueOnce(jsonResponse({ results: [company()] }));
    const lookup = createCompanyLookup({ fetch: fetchSpy });
    await expectApiError(lookup.search('u1', 'martin'), 503, 'LOOKUP_UNAVAILABLE');
    await expect(lookup.search('u1', 'martin')).resolves.toEqual([EXPECTED]);
  });

  it('allows 20 searches per user and per minute, then answers 429', async () => {
    let now = 0;
    const { lookup } = lookupWith([], { now: () => now });
    for (let index = 0; index < 20; index += 1) await lookup.search('u1', 'martin');
    await expectApiError(lookup.search('u1', 'martin'), 429, 'TOO_MANY_REQUESTS');
    // Another user has their own budget; the first gets theirs back after a minute.
    await expect(lookup.search('u2', 'martin')).resolves.toEqual([]);
    now = 60_000;
    await expect(lookup.search('u1', 'martin')).resolves.toEqual([]);
  });

  it('calls the base URL set in COMPANY_LOOKUP_BASE_URL', async () => {
    vi.stubEnv('COMPANY_LOOKUP_BASE_URL', 'https://mirror.example.test/v1/');
    const { lookup, fetchSpy } = lookupWith([]);
    await lookup.search('u1', 'martin');
    const url = calledUrl(fetchSpy);
    expect(url.origin + url.pathname).toBe('https://mirror.example.test/v1/search');
    vi.unstubAllEnvs();
  });
});

describe('GET /company/lookup', () => {
  let testDb: TestDb;
  let api: ReturnType<typeof httpClient>;
  let upstream: ReturnType<typeof vi.fn<typeof fetch>>;

  beforeAll(async () => {
    testDb = await startTestDb();
    upstream = vi.fn<typeof fetch>();
    const app = createApp({
      auth: testDb.auth,
      db: testDb.db,
      pingDb: () => Promise.resolve(),
      companyLookup: createCompanyLookup({ fetch: upstream }),
    });
    api = httpClient(app);
  });

  afterAll(async () => {
    await testDb.stop();
  });

  beforeEach(async () => {
    await testDb.reset();
    upstream.mockReset();
    upstream.mockImplementation(() => Promise.resolve(jsonResponse({ results: [company()] })));
  });

  async function signedIn() {
    return sessionCookie(await api.signUp());
  }

  it('answers 401 without a session and never calls the directory', async () => {
    const res = await api.get('/company/lookup?q=martin');
    expect(res.status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('returns the results matching the contract', async () => {
    const res = await api.get('/company/lookup?q=boulangerie%20martin', await signedIn());
    expect(res.status).toBe(200);
    expect(CompanyLookupResponseSchema.parse(await res.json())).toEqual({ results: [EXPECTED] });
  });

  it.each([
    ['missing', ''],
    ['2 characters once trimmed', '?q=%20ab%20'],
    ['over 100 characters', `?q=${'a'.repeat(101)}`],
  ])('answers 400 when q is %s', async (_label, search) => {
    const res = await api.get(`/company/lookup${search}`, await signedIn());
    expect(res.status).toBe(400);
    expect(ApiErrorBodySchema.parse(await res.json()).error.code).toBe('VALIDATION_ERROR');
    expect(upstream).not.toHaveBeenCalled();
  });

  it('answers 503 LOOKUP_UNAVAILABLE in the API error format when the directory fails', async () => {
    upstream.mockImplementation(() => Promise.resolve(jsonResponse({}, 429)));
    const res = await api.get('/company/lookup?q=martin', await signedIn());
    expect(res.status).toBe(503);
    expect(ApiErrorBodySchema.parse(await res.json()).error.code).toBe('LOOKUP_UNAVAILABLE');
  });
});
