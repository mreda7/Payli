/**
 * `/employees` through the Hono app, with the real migrations and Better Auth on an empty
 * Postgres (PGlite): create, read, update, archive, the paged list and its search, the NIR rules
 * (masked in the list, one active employee per NIR in a company), tenant isolation, and the
 * row ↔ contract mapper.
 */
import {
  ApiErrorBodySchema,
  EmployeeInputSchema,
  EmployeeListResponseSchema,
  EmployeeSchema,
  MeResponseSchema,
  type EmployeeInput,
} from '@payli/contracts';
import { schema } from '@payli/db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from './app.ts';
import { maskNir, toEmployee, toEmployeeColumns } from './employee.ts';
import { BASE, httpClient, sessionCookie, startTestDb, type TestDb } from './testing-db.ts';

const NOW = new Date('2026-12-09T10:00:00.000Z');

let testDb: TestDb;
let app: ReturnType<typeof createApp>;
let api: ReturnType<typeof httpClient>;

beforeAll(async () => {
  testDb = await startTestDb();
  app = createApp({
    auth: testDb.auth,
    db: testDb.db,
    pingDb: () => Promise.resolve(),
    now: () => NOW,
  });
  api = httpClient(app);
});

afterAll(async () => {
  await testDb.stop();
});

beforeEach(async () => {
  await testDb.reset();
});

/** A NIR with a valid key: 13 digits ending with `n`, then 97 − (those digits mod 97). */
function nirFor(n: number): string {
  const body = `1850578006${String(n).padStart(3, '0')}`;
  return `${body}${String(97 - (Number(body) % 97)).padStart(2, '0')}`;
}

const NIR = nirFor(84); // 185057800608491
const OTHER_NIR = nirFor(85);

const VALID_INPUT = {
  lastName: 'Martin',
  firstName: 'Julie',
  nir: NIR,
  birthDate: '1985-05-12',
  addressLine1: '3 rue des Lilas',
  postalCode: '69003',
  city: 'Lyon',
  jobTitle: 'Vendeuse',
  classification: 'Niveau II',
  status: 'non_cadre',
  contractType: 'CDI',
  hireDate: '2024-09-02',
  monthlyHours: 15_167,
  baseSalary: 245_678,
  pasRate: 75_000,
} satisfies EmployeeInput;

/** Signs up a user with its own company: its session cookie and company id. */
async function tenant(email: string) {
  const cookie = sessionCookie(await api.signUp({ email }));
  const { companyId } = MeResponseSchema.parse(await (await api.get('/me', cookie)).json());
  return { cookie, companyId };
}

type Tenant = Awaited<ReturnType<typeof tenant>>;

function send(
  method: string,
  path: string,
  options: { cookie?: string; body?: unknown; headers?: Record<string, string> } = {},
) {
  return app.request(`${BASE}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      origin: BASE,
      ...(options.cookie && { cookie: options.cookie }),
      ...options.headers,
    },
    ...(options.body !== undefined && { body: JSON.stringify(options.body) }),
  });
}

const createEmployee = (who: Tenant, body: unknown = VALID_INPUT) =>
  send('POST', '/employees', { cookie: who.cookie, body });
const getEmployee = (who: Tenant, id: string) => send('GET', `/employees/${id}`, who);
const putEmployee = (who: Tenant, id: string, body: unknown = VALID_INPUT) =>
  send('PUT', `/employees/${id}`, { cookie: who.cookie, body });
const archiveEmployee = (who: Tenant, id: string) => send('POST', `/employees/${id}/archive`, who);
const listEmployees = (who: Tenant, query = '') => send('GET', `/employees${query}`, who);

async function employeeOf(res: Response) {
  return EmployeeSchema.parse(await res.json());
}

async function listOf(res: Response) {
  expect(res.status).toBe(200);
  return EmployeeListResponseSchema.parse(await res.json());
}

async function errorOf(res: Response) {
  return ApiErrorBodySchema.parse(await res.json()).error;
}

/** Creates an employee and returns its id. */
async function created(who: Tenant, patch: Partial<EmployeeInput> = {}) {
  const res = await createEmployee(who, { ...VALID_INPUT, ...patch });
  expect(res.status).toBe(201);
  return (await employeeOf(res)).id;
}

describe('authentication', () => {
  it('answers 401 on every route without a session', async () => {
    const id = '00000000-0000-4000-8000-000000000000';
    const responses = await Promise.all([
      send('GET', '/employees'),
      send('POST', '/employees', { body: VALID_INPUT }),
      send('GET', `/employees/${id}`),
      send('PUT', `/employees/${id}`, { body: VALID_INPUT }),
      send('POST', `/employees/${id}/archive`),
    ]);

    expect(responses.map((res) => res.status)).toEqual([401, 401, 401, 401, 401]);
  });
});

describe('POST /employees', () => {
  it('creates the employee and returns its full file', async () => {
    const alice = await tenant('alice@example.fr');

    const res = await createEmployee(alice, { ...VALID_INPUT, nir: '1 85 05 78 006 084 91' });

    expect(res.status).toBe(201);
    const employee = await employeeOf(res);
    expect(employee).toMatchObject({
      ...VALID_INPUT,
      addressLine2: null,
      exitDate: null,
      archivedAt: null,
    });
    expect(await employeeOf(await getEmployee(alice, employee.id))).toEqual(employee);
  });

  it('applies the defaults of the optional fields', async () => {
    const alice = await tenant('alice@example.fr');
    const minimal: Partial<EmployeeInput> = { ...VALID_INPUT };
    delete minimal.monthlyHours;
    delete minimal.pasRate;
    delete minimal.classification;

    const employee = await employeeOf(await createEmployee(alice, minimal));

    expect(employee).toMatchObject({ monthlyHours: 15_167, pasRate: null, classification: null });
  });

  it('answers 400 on an invalid NIR without repeating it', async () => {
    const alice = await tenant('alice@example.fr');
    const wrongKey = '185057800608490';

    const res = await createEmployee(alice, { ...VALID_INPUT, nir: wrongKey });

    expect(res.status).toBe(400);
    const text = await res.text();
    expect(text).not.toContain(wrongKey);
    expect(ApiErrorBodySchema.parse(JSON.parse(text)).error.code).toBe('VALIDATION_ERROR');
  });

  it.each([
    ['null', null],
    ['a string', 'x'],
    ['an array', []],
  ])('answers 400, never 500, on a body that is %s', async (_case, body) => {
    const alice = await tenant('alice@example.fr');

    const res = await createEmployee(alice, body);

    expect(res.status).toBe(400);
  });

  it('answers 409 on a NIR already held by an active employee, without repeating it', async () => {
    const alice = await tenant('alice@example.fr');
    await created(alice);

    const res = await createEmployee(alice, { ...VALID_INPUT, firstName: 'Paul' });

    expect(res.status).toBe(409);
    const text = await res.text();
    expect(text).not.toContain(NIR);
    expect(ApiErrorBodySchema.parse(JSON.parse(text)).error.code).toBe('EMPLOYEE_NIR_TAKEN');
    expect((await listOf(await listEmployees(alice))).total).toBe(1);
  });

  it('answers 409 to the second of two concurrent creations with the same NIR', async () => {
    const alice = await tenant('alice@example.fr');

    const responses = await Promise.all([createEmployee(alice), createEmployee(alice)]);

    expect(responses.map((res) => res.status).sort()).toEqual([201, 409]);
    const conflict = responses.find((res) => res.status === 409);
    expect((await errorOf(conflict ?? new Response())).code).toBe('EMPLOYEE_NIR_TAKEN');
  });

  it('accepts the same NIR in two companies', async () => {
    const alice = await tenant('alice@example.fr');
    const bob = await tenant('bob@example.fr');

    expect((await createEmployee(alice)).status).toBe(201);
    expect((await createEmployee(bob)).status).toBe(201);
  });
});

describe('GET /employees/:id', () => {
  it('returns the full NIR, needed by the edit form', async () => {
    const alice = await tenant('alice@example.fr');
    const id = await created(alice);

    expect((await employeeOf(await getEmployee(alice, id))).nir).toBe(NIR);
  });

  it('answers 404 on an unknown id', async () => {
    const alice = await tenant('alice@example.fr');

    const res = await getEmployee(alice, '00000000-0000-4000-8000-000000000000');

    expect(res.status).toBe(404);
    expect((await errorOf(res)).code).toBe('NOT_FOUND');
  });

  it.each(['not-a-uuid', '123', "1' or '1'='1"])(
    'answers 400 or 404, never 500, on the id %s',
    async (id) => {
      const alice = await tenant('alice@example.fr');

      const responses = await Promise.all([
        getEmployee(alice, encodeURIComponent(id)),
        putEmployee(alice, encodeURIComponent(id)),
        archiveEmployee(alice, encodeURIComponent(id)),
      ]);

      for (const res of responses) expect([400, 404]).toContain(res.status);
    },
  );
});

describe('PUT /employees/:id', () => {
  it('updates the employee and returns its file', async () => {
    const alice = await tenant('alice@example.fr');
    const id = await created(alice);

    const res = await putEmployee(alice, id, {
      ...VALID_INPUT,
      city: 'Paris',
      postalCode: '75011',
      exitDate: '2026-12-31',
      pasRate: null,
    });

    expect(res.status).toBe(200);
    const employee = await employeeOf(res);
    expect(employee).toMatchObject({
      id,
      city: 'Paris',
      postalCode: '75011',
      exitDate: '2026-12-31',
      pasRate: null,
    });
    expect(await employeeOf(await getEmployee(alice, id))).toEqual(employee);
  });

  it('keeps its own NIR', async () => {
    const alice = await tenant('alice@example.fr');
    const id = await created(alice);

    expect((await putEmployee(alice, id, { ...VALID_INPUT, city: 'Paris' })).status).toBe(200);
  });

  it("answers 409 when the NIR is changed to another active employee's", async () => {
    const alice = await tenant('alice@example.fr');
    await created(alice);
    const id = await created(alice, { nir: OTHER_NIR, firstName: 'Paul' });

    const res = await putEmployee(alice, id, { ...VALID_INPUT, firstName: 'Paul' });

    expect(res.status).toBe(409);
    const text = await res.text();
    expect(text).not.toContain(NIR);
    expect(ApiErrorBodySchema.parse(JSON.parse(text)).error.code).toBe('EMPLOYEE_NIR_TAKEN');
    expect((await employeeOf(await getEmployee(alice, id))).nir).toBe(OTHER_NIR);
  });

  it.each([
    ['null', null],
    ['a string', 'x'],
    ['an array', []],
  ])('answers 400, never 500, on a body that is %s', async (_case, body) => {
    const alice = await tenant('alice@example.fr');
    const id = await created(alice);

    expect((await putEmployee(alice, id, body)).status).toBe(400);
  });

  it('answers 404 on an unknown id', async () => {
    const alice = await tenant('alice@example.fr');

    const res = await putEmployee(alice, '00000000-0000-4000-8000-000000000000');

    expect(res.status).toBe(404);
  });
});

describe('POST /employees/:id/archive', () => {
  it('archives the employee at the clock time, never deletes it', async () => {
    const alice = await tenant('alice@example.fr');
    const id = await created(alice);

    const res = await archiveEmployee(alice, id);

    expect(res.status).toBe(200);
    expect((await employeeOf(res)).archivedAt).toBe(NOW.toISOString());
    const rows = await testDb.db
      .select({ id: schema.employees.id })
      .from(schema.employees)
      .where(eq(schema.employees.id, id));
    expect(rows).toHaveLength(1);
  });

  it('has no DELETE route', async () => {
    const alice = await tenant('alice@example.fr');
    const id = await created(alice);

    const res = await send('DELETE', `/employees/${id}`, alice);

    expect(res.status).toBe(404);
    expect((await getEmployee(alice, id)).status).toBe(200);
  });

  it('keeps an archived employee readable but read-only', async () => {
    const alice = await tenant('alice@example.fr');
    const id = await created(alice);
    await archiveEmployee(alice, id);

    const put = await putEmployee(alice, id, { ...VALID_INPUT, city: 'Paris' });
    const again = await archiveEmployee(alice, id);
    const get = await getEmployee(alice, id);

    expect(put.status).toBe(409);
    expect((await errorOf(put)).code).toBe('EMPLOYEE_ARCHIVED');
    expect(again.status).toBe(409);
    expect((await errorOf(again)).code).toBe('EMPLOYEE_ARCHIVED');
    expect(get.status).toBe(200);
    expect(await employeeOf(get)).toMatchObject({ city: 'Lyon', archivedAt: NOW.toISOString() });
  });

  it("frees the archived employee's NIR", async () => {
    const alice = await tenant('alice@example.fr');
    const id = await created(alice);
    await archiveEmployee(alice, id);

    expect((await createEmployee(alice)).status).toBe(201);
  });

  it('answers 404 on an unknown id', async () => {
    const alice = await tenant('alice@example.fr');

    const res = await archiveEmployee(alice, '00000000-0000-4000-8000-000000000000');

    expect(res.status).toBe(404);
  });
});

describe('GET /employees', () => {
  it('lists the active employees with the NIR masked to its last 5 characters', async () => {
    const alice = await tenant('alice@example.fr');
    const id = await created(alice);

    const res = await listEmployees(alice);

    const text = await res.clone().text();
    expect(text).not.toContain(NIR);
    expect(await listOf(res)).toEqual({
      items: [
        {
          id,
          lastName: 'Martin',
          firstName: 'Julie',
          jobTitle: 'Vendeuse',
          status: 'non_cadre',
          contractType: 'CDI',
          hireDate: '2024-09-02',
          exitDate: null,
          maskedNir: '••••••••••08491',
          archivedAt: null,
        },
      ],
      page: 1,
      pageSize: 20,
      total: 1,
    });
  });

  it('pages by 20, sorted by last name, first name, then id', async () => {
    const alice = await tenant('alice@example.fr');
    for (let n = 0; n < 21; n++) {
      await created(alice, {
        nir: nirFor(n),
        lastName: `Nom${String(20 - n).padStart(2, '0')}`,
        firstName: n % 2 === 0 ? 'Bea' : 'Anne',
      });
    }

    const first = await listOf(await listEmployees(alice, '?page=1'));
    const second = await listOf(await listEmployees(alice, '?page=2'));
    const beyond = await listOf(await listEmployees(alice, '?page=3'));

    expect(first.items).toHaveLength(20);
    expect(first.total).toBe(21);
    expect(first.items[0]?.lastName).toBe('Nom00');
    expect(second.items.map((item) => item.lastName)).toEqual(['Nom20']);
    expect(beyond).toMatchObject({ items: [], page: 3, total: 21 });
  });

  it('sorts by first name, then id, on the same last name', async () => {
    const alice = await tenant('alice@example.fr');
    await created(alice, { nir: nirFor(1), firstName: 'Zoé' });
    await created(alice, { nir: nirFor(2), firstName: 'Anne' });
    await created(alice, { nir: nirFor(3), firstName: 'Anne' });

    const { items } = await listOf(await listEmployees(alice));

    expect(items.map((item) => item.firstName)).toEqual(['Anne', 'Anne', 'Zoé']);
    expect([items[0]?.id, items[1]?.id]).toEqual([items[0]?.id, items[1]?.id].sort());
  });

  describe('search', () => {
    let alice: Tenant;

    beforeEach(async () => {
      alice = await tenant('alice@example.fr');
      await created(alice, { nir: nirFor(1), lastName: 'Martin', firstName: 'Julie' });
      await created(alice, { nir: nirFor(2), lastName: 'Durand', firstName: 'Paul' });
      await created(alice, { nir: nirFor(3), lastName: '100%_Bio', firstName: 'Léa' });
      await created(alice, { nir: nirFor(4), lastName: '100xxBio', firstName: 'Max' });
    });

    const names = async (q: string) =>
      (await listOf(await listEmployees(alice, `?q=${encodeURIComponent(q)}`))).items.map(
        (item) => item.lastName,
      );

    it('matches the last or the first name, whatever the case', async () => {
      expect(await names('MART')).toEqual(['Martin']);
      expect(await names('paul')).toEqual(['Durand']);
    });

    it('matches "first last" and "last first"', async () => {
      expect(await names('julie martin')).toEqual(['Martin']);
      expect(await names('Durand Paul')).toEqual(['Durand']);
    });

    it('reads % and _ literally', async () => {
      expect(await names('%_')).toEqual(['100%_Bio']);
      expect(await names('100_')).toEqual([]);
      expect(await names('%')).toEqual(['100%_Bio']);
    });

    it('reads a backslash literally', async () => {
      expect(await names('\\')).toEqual([]);
    });

    it('counts the matches only', async () => {
      const res = await listOf(await listEmployees(alice, '?q=martin'));

      expect(res.total).toBe(1);
    });

    it('treats an empty search as no search', async () => {
      expect(await names('  ')).toHaveLength(4);
    });
  });

  it('lists the archived employees only with archived=true', async () => {
    const alice = await tenant('alice@example.fr');
    const active = await created(alice, { nir: nirFor(1) });
    const archived = await created(alice, { nir: nirFor(2) });
    await archiveEmployee(alice, archived);

    const activeList = await listOf(await listEmployees(alice, '?archived=false'));
    const archivedList = await listOf(await listEmployees(alice, '?archived=true'));

    expect(activeList.items.map((item) => item.id)).toEqual([active]);
    expect(archivedList.items.map((item) => item.id)).toEqual([archived]);
    expect(archivedList.items[0]?.archivedAt).toBe(NOW.toISOString());
  });

  it('answers 400 on an invalid page', async () => {
    const alice = await tenant('alice@example.fr');

    expect((await listEmployees(alice, '?page=0')).status).toBe(400);
  });
});

describe('database write failures', () => {
  it('rethrow an error that carries neither the NIR nor the salary', async () => {
    const alice = await tenant('alice@example.fr');
    const id = await created(alice, { nir: OTHER_NIR });
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await testDb.sql`alter table employees add constraint test_write_fails check (false) not valid`;
    try {
      const responses = [await createEmployee(alice), await putEmployee(alice, id)];

      for (const res of responses) {
        expect(res.status).toBe(500);
        const text = await res.text();
        expect(text).not.toContain(NIR);
        expect(text).not.toContain(String(VALID_INPUT.baseSalary));
      }
      expect(logged).toHaveBeenCalled();
      for (const call of logged.mock.calls) {
        const error = call.find((arg) => arg instanceof Error);
        expect(error).toBeInstanceOf(Error);
        expect(error?.message).toMatch(/^Employee write failed \(23514\)$/);
        expect(error?.cause).toBeUndefined();
        const dump = JSON.stringify(call, Object.getOwnPropertyNames(error ?? {}));
        expect(dump).not.toContain(NIR);
        expect(dump).not.toContain(String(VALID_INPUT.baseSalary));
      }
    } finally {
      await testDb.sql`alter table employees drop constraint test_write_fails`;
      logged.mockRestore();
    }
  });
});

describe('tenant isolation', () => {
  let alice: Tenant;
  let bob: Tenant;
  let bobActive: string;
  let bobArchived: string;

  beforeEach(async () => {
    alice = await tenant('alice@example.fr');
    bob = await tenant('bob@example.fr');
    bobActive = await created(bob, { nir: nirFor(1) });
    bobArchived = await created(bob, { nir: nirFor(2) });
    await archiveEmployee(bob, bobArchived);
  });

  it("never lists another company's employees, active or archived", async () => {
    await created(alice, { nir: nirFor(3) });

    const active = await listOf(await listEmployees(alice));
    const archived = await listOf(await listEmployees(alice, '?archived=true'));

    expect(active.total).toBe(1);
    expect(active.items.map((item) => item.id)).not.toContain(bobActive);
    expect(archived).toMatchObject({ items: [], total: 0 });
  });

  it("answers 404 to a read, a change or an archiving of another company's employee", async () => {
    for (const id of [bobActive, bobArchived]) {
      const responses = [
        await getEmployee(alice, id),
        // The NIR is the one of Bob's active employee: 404 comes before any 409.
        await putEmployee(alice, id, { ...VALID_INPUT, nir: nirFor(1) }),
        await archiveEmployee(alice, id),
      ];
      for (const res of responses) {
        expect(res.status).toBe(404);
        expect((await errorOf(res)).code).toBe('NOT_FOUND');
      }
    }
    const [activeRow] = await testDb.db
      .select()
      .from(schema.employees)
      .where(eq(schema.employees.id, bobActive));
    expect(activeRow).toMatchObject({ city: 'Lyon', archivedAt: null });
  });

  it('answers the same 404 as for an employee that does not exist', async () => {
    const other = await getEmployee(alice, bobActive);
    const missing = await getEmployee(alice, '00000000-0000-4000-8000-000000000000');

    expect(await other.json()).toEqual(await missing.json());
  });

  it('ignores a company id sent in the body, the query or a header', async () => {
    const options = {
      cookie: alice.cookie,
      headers: { 'x-company-id': bob.companyId },
      body: { ...VALID_INPUT, nir: nirFor(3), companyId: bob.companyId },
    };

    const res = await send('POST', `/employees?companyId=${bob.companyId}`, options);
    // A GET carries no body: only the query and the header are sent.
    const list = await send('GET', `/employees?companyId=${bob.companyId}`, {
      cookie: options.cookie,
      headers: options.headers,
    });

    expect(res.status).toBe(201);
    const { id } = await employeeOf(res);
    const [row] = await testDb.db
      .select({ companyId: schema.employees.companyId })
      .from(schema.employees)
      .where(eq(schema.employees.id, id));
    expect(row?.companyId).toBe(alice.companyId);
    expect((await listOf(list)).items.map((item) => item.id)).toEqual([id]);
    expect((await listOf(await listEmployees(bob))).total).toBe(1);
  });
});

describe('mapper', () => {
  const row = {
    id: '00000000-0000-4000-8000-000000000001',
    companyId: '00000000-0000-4000-8000-000000000002',
    ...VALID_INPUT,
    addressLine2: null,
    exitDate: null,
    archivedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
  };

  it.each([
    [15_167, '151.67'],
    [8_667, '86.67'],
    [1, '0.01'],
    [22_750, '227.50'],
  ])('round-trips %i hundredths of an hour as %s', (monthlyHours, numeric) => {
    const columns = toEmployeeColumns(EmployeeInputSchema.parse({ ...VALID_INPUT, monthlyHours }));

    expect(columns.monthlyHours).toBe(numeric);
    expect(toEmployee({ ...row, ...columns }).monthlyHours).toBe(monthlyHours);
  });

  it.each([
    [75_000, '7.5000'],
    [0, '0.0000'],
    [null, null],
  ])('round-trips the PAS rate %s as %s', (pasRate, numeric) => {
    const columns = toEmployeeColumns(EmployeeInputSchema.parse({ ...VALID_INPUT, pasRate }));

    expect(columns.pasRate).toBe(numeric);
    expect(toEmployee({ ...row, ...columns }).pasRate).toBe(pasRate);
  });

  it.each([
    [71_234, '7.1234'],
    [1, '0.0001'],
    [1_000_000, '100.0000'],
  ])('round-trips the PAS rate %i to the ten-thousandth of a percent as %s', (pasRate, numeric) => {
    const columns = toEmployeeColumns(EmployeeInputSchema.parse({ ...VALID_INPUT, pasRate }));

    expect(columns.pasRate).toBe(numeric);
    expect(toEmployee({ ...row, ...columns }).pasRate).toBe(pasRate);
  });

  it('maps a base salary of 0 to baseSalaryCents and back', () => {
    const columns = toEmployeeColumns(EmployeeInputSchema.parse({ ...VALID_INPUT, baseSalary: 0 }));

    expect(columns.baseSalaryCents).toBe(0);
    expect(toEmployee({ ...row, ...columns }).baseSalary).toBe(0);
  });

  it('maps the base salary to baseSalaryCents and back', () => {
    const columns = toEmployeeColumns(EmployeeInputSchema.parse(VALID_INPUT));

    expect(columns.baseSalaryCents).toBe(245_678);
    expect(toEmployee({ ...row, ...columns }).baseSalary).toBe(245_678);
  });

  it.each([
    ['185057800608491', '••••••••••08491'],
    ['185052A00608435', '••••••••••08435'],
  ])('masks %s to its last 5 characters', (nir, masked) => {
    expect(maskNir(nir)).toBe(masked);
  });
});
