/**
 * The SMIC rule on `POST` and `PUT /employees` (M2-US1-T4), on the 2026 rate reference the
 * migrations seed (12.02 €, then 12.31 € from June 1, then 12.51 € from December 1). No `reset`:
 * it would empty the reference, so each test signs up its own company.
 */
import {
  ApiErrorBodySchema,
  EmployeeSchema,
  MeResponseSchema,
  SalaryBelowSmicDetailsSchema,
  type EmployeeInput,
} from '@payli/contracts';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { createApp } from './app.ts';
import { BASE, httpClient, sessionCookie, startTestDb, type TestDb } from './testing-db.ts';

const DECEMBER = new Date('2026-12-09T10:00:00.000Z');

let testDb: TestDb;
let signUps = 0;

beforeAll(async () => {
  testDb = await startTestDb();
});

afterAll(async () => {
  await testDb.stop();
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** The app with its clock set to `now`. */
function appAt(now: Date) {
  return createApp({
    auth: testDb.auth,
    db: testDb.db,
    pingDb: () => Promise.resolve(),
    now: () => now,
  });
}

/** A NIR with a valid key: 13 digits ending with `n`, then 97 − (those digits mod 97). */
function nirFor(n: number): string {
  const body = `1850578006${String(n).padStart(3, '0')}`;
  return `${body}${String(97 - (Number(body) % 97)).padStart(2, '0')}`;
}

const INPUT = {
  lastName: 'Martin',
  firstName: 'Julie',
  nir: nirFor(84),
  birthDate: '1985-05-12',
  addressLine1: '3 rue des Lilas',
  postalCode: '69003',
  city: 'Lyon',
  jobTitle: 'Vendeuse',
  status: 'non_cadre',
  contractType: 'CDI',
  hireDate: '2024-09-02',
  monthlyHours: 15_167,
  baseSalary: 189_735,
} satisfies EmployeeInput;

/** Signs up a new user with its own company: its session cookie. */
async function tenant(app: ReturnType<typeof appAt>) {
  signUps += 1;
  const api = httpClient(app);
  const cookie = sessionCookie(await api.signUp({ email: `smic-${String(signUps)}@example.fr` }));
  MeResponseSchema.parse(await (await api.get('/me', cookie)).json());
  return cookie;
}

function send(
  app: ReturnType<typeof appAt>,
  method: string,
  path: string,
  cookie: string,
  body: unknown,
) {
  return app.request(`${BASE}${path}`, {
    method,
    headers: { 'content-type': 'application/json', origin: BASE, cookie },
    body: JSON.stringify(body),
  });
}

const post = (app: ReturnType<typeof appAt>, cookie: string, patch: Partial<EmployeeInput>) =>
  send(app, 'POST', '/employees', cookie, { ...INPUT, ...patch });

/** The `422 SALARY_BELOW_SMIC` of a response: its message and its contract details. */
async function belowSmic(res: Response) {
  expect(res.status).toBe(422);
  const { error } = ApiErrorBodySchema.parse(await res.json());
  expect(error.code).toBe('SALARY_BELOW_SMIC');
  return { message: error.message, details: SalaryBelowSmicDetailsSchema.parse(error.details) };
}

describe('POST /employees', () => {
  it('answers 422 SALARY_BELOW_SMIC with the minimum, never the salary sent', async () => {
    const app = appAt(DECEMBER);
    const errors = vi.spyOn(console, 'error');
    const warnings = vi.spyOn(console, 'warn');
    const res = await post(app, await tenant(app), { baseSalary: 189_734 });
    const text = await res.clone().text();
    const { message, details } = await belowSmic(res);

    expect(details).toEqual({
      minimumSalary: 189_735,
      smicHourly: 1_251,
      referenceDate: '2026-12-09',
    });
    expect(message).toContain('1\u202f897,35\u00a0€');
    expect(message).toContain('09/12/2026');
    expect(text).not.toMatch(/189734|1\u202f897,34|15167|151,67/);
    expect(errors).not.toHaveBeenCalled();
    expect(warnings).not.toHaveBeenCalled();
  });

  it('accepts a salary equal to the minimum', async () => {
    const app = appAt(DECEMBER);
    expect((await post(app, await tenant(app), { baseSalary: 189_735 })).status).toBe(201);
  });

  it('judges a part time against its own minimum', async () => {
    const app = appAt(DECEMBER);
    const cookie = await tenant(app);
    const partTime = { monthlyHours: 9_317 };
    const { details } = await belowSmic(
      await post(app, cookie, { ...partTime, baseSalary: 116_551 }),
    );
    expect(details.minimumSalary).toBe(116_552);
    expect((await post(app, cookie, { ...partTime, baseSalary: 116_552 })).status).toBe(201);
  });

  it('applies to a cadre as to a non-cadre', async () => {
    const app = appAt(DECEMBER);
    await belowSmic(await post(app, await tenant(app), { status: 'cadre', baseSalary: 150_000 }));
  });

  it('judges a 16-year-old against the SMIC reduced by 20 %', async () => {
    const app = appAt(DECEMBER);
    const cookie = await tenant(app);
    const minor = { birthDate: '2010-01-01', hireDate: '2026-12-01', nir: nirFor(86) };
    const { details } = await belowSmic(await post(app, cookie, { ...minor, baseSalary: 151_787 }));
    expect(details.minimumSalary).toBe(151_788);
    expect((await post(app, cookie, { ...minor, baseSalary: 151_788 })).status).toBe(201);
  });

  it.each([
    { hireDate: '2026-05-31', smic: 1_202, minimum: 182_303 },
    { hireDate: '2026-06-01', smic: 1_231, minimum: 186_702 },
    { hireDate: '2026-11-30', smic: 1_231, minimum: 186_702 },
    { hireDate: '2026-12-01', smic: 1_251, minimum: 189_735 },
  ])(
    'reads the SMIC of a future hire on $hireDate: $smic cents',
    async ({ hireDate, smic, minimum }) => {
      const app = appAt(new Date('2026-03-02T10:00:00.000Z'));
      const cookie = await tenant(app);
      const { details } = await belowSmic(
        await post(app, cookie, { hireDate, baseSalary: minimum - 1 }),
      );
      expect(details).toEqual({
        minimumSalary: minimum,
        smicHourly: smic,
        referenceDate: hireDate,
      });
      expect((await post(app, cookie, { hireDate, baseSalary: minimum })).status).toBe(201);
    },
  );

  it('reads the SMIC of today for a past hire', async () => {
    const app = appAt(new Date('2026-07-01T10:00:00.000Z'));
    const { details } = await belowSmic(
      await post(app, await tenant(app), { hireDate: '2026-02-02', baseSalary: 182_303 }),
    );
    expect(details).toEqual({
      minimumSalary: 186_702,
      smicHourly: 1_231,
      referenceDate: '2026-07-01',
    });
  });

  it('reads the SMIC of an exit date already past', async () => {
    const app = appAt(DECEMBER);
    const exited = { hireDate: '2026-02-02', exitDate: '2026-05-29' };
    expect((await post(app, await tenant(app), { ...exited, baseSalary: 182_303 })).status).toBe(
      201,
    );
  });

  it('falls back on the latest rate set after the reference, with a warning', async () => {
    const app = appAt(DECEMBER);
    const warnings = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { details } = await belowSmic(
      await post(app, await tenant(app), { hireDate: '2027-02-01', baseSalary: 189_734 }),
    );
    expect(details).toEqual({
      minimumSalary: 189_735,
      smicHourly: 1_251,
      referenceDate: '2027-02-01',
    });
    expect(warnings).toHaveBeenCalledTimes(1);
    expect(warnings.mock.calls[0]?.map(String).join(' ')).not.toMatch(/189734|Martin|185057/);
  });

  it('does not check before the first rate set', async () => {
    const app = appAt(new Date('2025-06-02T10:00:00.000Z'));
    const res = await post(app, await tenant(app), { hireDate: '2025-06-02', baseSalary: 100_000 });
    expect(res.status).toBe(201);
  });
});

describe('PUT /employees/:id', () => {
  /** An employee hired in July at the June minimum (12.31 €), below the December one. */
  async function hiredInJuly() {
    const july = appAt(new Date('2026-07-01T10:00:00.000Z'));
    const cookie = await tenant(july);
    const res = await post(july, cookie, { hireDate: '2026-07-01', baseSalary: 186_702 });
    expect(res.status).toBe(201);
    const { id } = EmployeeSchema.parse(await res.json());
    return { cookie, id };
  }

  const put = (cookie: string, id: string, patch: Partial<EmployeeInput>) =>
    send(appAt(DECEMBER), 'PUT', `/employees/${id}`, cookie, {
      ...INPUT,
      hireDate: '2026-07-01',
      baseSalary: 186_702,
      ...patch,
    });

  it('accepts a change of address only after the SMIC went up', async () => {
    const { cookie, id } = await hiredInJuly();
    const res = await put(cookie, id, { addressLine1: '5 avenue Foch' });
    expect(res.status).toBe(200);
    expect(EmployeeSchema.parse(await res.json()).addressLine1).toBe('5 avenue Foch');
  });

  it.each([
    { field: 'the salary', patch: { baseSalary: 186_703 } },
    { field: 'the hours', patch: { monthlyHours: 15_100 } },
    { field: 'the hire date', patch: { hireDate: '2026-07-02' } },
    { field: 'the exit date', patch: { exitDate: '2027-06-30' } },
    { field: 'the birth date', patch: { birthDate: '1985-05-13' } },
  ])('checks the SMIC of today when $field changes', async ({ patch }) => {
    const { cookie, id } = await hiredInJuly();
    const { details } = await belowSmic(await put(cookie, id, patch));
    expect(details.smicHourly).toBe(1_251);
    expect(details.referenceDate).toBe('2026-12-09');
  });

  it('answers 404 before 422 on another company employee', async () => {
    const { id } = await hiredInJuly();
    const other = await tenant(appAt(DECEMBER));
    expect((await put(other, id, { baseSalary: 0 })).status).toBe(404);
  });

  it('answers 404 for a missing employee without reading the rate reference', async () => {
    const cookie = await tenant(appAt(DECEMBER));
    const warnings = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const missing = '00000000-0000-4000-8000-000000000000';
    const res = await put(cookie, missing, { hireDate: '2027-02-01', baseSalary: 0 });
    expect(res.status).toBe(404);
    expect(warnings).not.toHaveBeenCalled();
  });

  it('answers 409 for an archived employee before checking the SMIC', async () => {
    const { cookie, id } = await hiredInJuly();
    const archive = await send(appAt(DECEMBER), 'POST', `/employees/${id}/archive`, cookie, {});
    expect(archive.status).toBe(200);
    const res = await put(cookie, id, { baseSalary: 0 });
    expect(res.status).toBe(409);
    expect(ApiErrorBodySchema.parse(await res.json()).error.code).toBe('EMPLOYEE_ARCHIVED');
  });

  it('does not read the rate reference when no field of the rule changes', async () => {
    const july = appAt(new Date('2026-07-01T10:00:00.000Z'));
    const cookie = await tenant(july);
    const future = { hireDate: '2027-02-01', baseSalary: 189_735 };
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const res = await post(july, cookie, future);
    expect(res.status).toBe(201);
    const { id } = EmployeeSchema.parse(await res.json());
    vi.restoreAllMocks();

    const warnings = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const edit = await put(cookie, id, { ...future, addressLine1: '5 avenue Foch' });
    expect(edit.status).toBe(200);
    expect(warnings).not.toHaveBeenCalled();
  });
});
