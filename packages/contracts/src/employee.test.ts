import { describe, expect, it } from 'vitest';

import { ApiErrorCodeSchema } from './api.ts';
import {
  DEFAULT_MONTHLY_HOURS,
  EMPLOYEE_PAGE_SIZE,
  EmployeeIdParamSchema,
  EmployeeInputSchema,
  EmployeeListItemSchema,
  EmployeeListQuerySchema,
  EmployeeListResponseSchema,
  EmployeeSchema,
  MAX_MONTHLY_HOURS,
  NirSchema,
  SalaryBelowSmicDetailsSchema,
  isValidNir,
} from './employee.ts';

/** Codes and paths of the issues a value raises, in order. */
function issuesOf(
  schema: {
    safeParse: (value: unknown) => { error?: { issues: { code: string; path: PropertyKey[] }[] } };
  },
  value: unknown,
) {
  return (schema.safeParse(value).error?.issues ?? []).map(({ code, path }) => ({ code, path }));
}

/** Messages of the issues a value raises. */
function messagesOf(
  schema: { safeParse: (value: unknown) => { error?: { issues: { message: string }[] } } },
  value: unknown,
) {
  return (schema.safeParse(value).error?.issues ?? []).map(({ message }) => message);
}

// Keys computed as 97 − (first 13 digits mod 97), with 2A → 19 and 2B → 18.
const VALID_NIR = '185057800608491';
const CORSICA_2A_NIR = '185052A00608435';
const CORSICA_2B_NIR = '185052B00608462';

const validInput = {
  lastName: 'Martin',
  firstName: 'Julie',
  nir: VALID_NIR,
  birthDate: '1985-05-12',
  addressLine1: '3 rue des Lilas',
  postalCode: '69003',
  city: 'Lyon',
  jobTitle: 'Vendeuse',
  status: 'non_cadre',
  contractType: 'CDI',
  hireDate: '2024-09-02',
  baseSalary: 190_000,
};

describe('isValidNir', () => {
  it.each([VALID_NIR, '290022000401288', '175112001234556', '269079935110012'])(
    'accepts %s, whose key matches',
    (nir) => {
      expect(isValidNir(nir)).toBe(true);
    },
  );

  it.each([CORSICA_2A_NIR, CORSICA_2B_NIR])('accepts the Corsican NIR %s', (nir) => {
    expect(isValidNir(nir)).toBe(true);
  });

  it('computes the Corsican key with 2A → 19 and 2B → 18, not the other way round', () => {
    expect(isValidNir('185052A00608462')).toBe(false);
    expect(isValidNir('185052B00608435')).toBe(false);
  });

  it.each(['185057800608490', '185057800608400', '185057800608498'])(
    'refuses %s, whose key is wrong',
    (nir) => {
      expect(isValidNir(nir)).toBe(false);
    },
  );

  it.each(['18505780060849', '1850578006084911', '185052C00608435', '', 'ABCDEFGHIJKLMNO'])(
    'refuses %j, which does not have the NIR format',
    (nir) => {
      expect(isValidNir(nir)).toBe(false);
    },
  );
});

describe('NirSchema', () => {
  it('removes spaces and uppercases a Corsican NIR', () => {
    expect(NirSchema.parse('1 85 05 2a 006 084 35')).toBe(CORSICA_2A_NIR);
  });

  it('reports a wrong format as invalid_format', () => {
    expect(issuesOf(NirSchema, '18505780060849')).toEqual([{ code: 'invalid_format', path: [] }]);
  });

  it('reports a wrong key alone, as custom', () => {
    expect(issuesOf(NirSchema, '185057800608490')).toEqual([{ code: 'custom', path: [] }]);
  });

  it.each(['185057800608490', '1850578006084', '1 85 05 78 006 084 90'])(
    'never repeats the NIR typed in its message (%s)',
    (nir) => {
      const messages = messagesOf(NirSchema, nir);
      expect(messages.length).toBeGreaterThan(0);
      for (const message of messages) {
        expect(message).not.toContain(nir);
        expect(message).not.toContain(nir.replace(/\s/g, ''));
        expect(message).not.toContain('0060849');
      }
    },
  );
});

describe('EmployeeInputSchema', () => {
  it('accepts a complete employee and applies the defaults', () => {
    expect(EmployeeInputSchema.parse(validInput)).toEqual({
      ...validInput,
      addressLine2: null,
      classification: null,
      exitDate: null,
      monthlyHours: 15_167,
      pasRate: null,
    });
  });

  it('defaults the monthly hours to 151.67 h, in hundredths of an hour', () => {
    expect(DEFAULT_MONTHLY_HOURS).toBe(15_167);
    expect(EmployeeInputSchema.parse(validInput).monthlyHours).toBe(15_167);
  });

  it('trims the text fields', () => {
    const parsed = EmployeeInputSchema.parse({
      ...validInput,
      lastName: '  Martin ',
      firstName: ' Julie',
      jobTitle: 'Vendeuse  ',
      city: ' Lyon ',
      addressLine1: ' 3 rue des Lilas ',
    });
    expect(parsed).toMatchObject({
      lastName: 'Martin',
      firstName: 'Julie',
      jobTitle: 'Vendeuse',
      city: 'Lyon',
      addressLine1: '3 rue des Lilas',
    });
  });

  it.each(['lastName', 'firstName', 'jobTitle', 'city', 'addressLine1'])(
    'refuses a blank %s',
    (field) => {
      expect(issuesOf(EmployeeInputSchema, { ...validInput, [field]: '   ' })).toEqual([
        { code: 'too_small', path: [field] },
      ]);
    },
  );

  it.each([
    ['lastName', 100],
    ['firstName', 100],
    ['jobTitle', 100],
    ['city', 100],
    ['addressLine1', 200],
  ] as const)('accepts %s up to %i characters and refuses one more', (field, max) => {
    expect(EmployeeInputSchema.safeParse({ ...validInput, [field]: 'a'.repeat(max) }).success).toBe(
      true,
    );
    expect(issuesOf(EmployeeInputSchema, { ...validInput, [field]: 'a'.repeat(max + 1) })).toEqual([
      { code: 'too_big', path: [field] },
    ]);
  });

  it.each(['addressLine2', 'classification'] as const)(
    'turns an empty or blank %s into null',
    (field) => {
      expect(EmployeeInputSchema.parse({ ...validInput, [field]: '' })[field]).toBeNull();
      expect(EmployeeInputSchema.parse({ ...validInput, [field]: '   ' })[field]).toBeNull();
    },
  );

  it('keeps a trimmed classification', () => {
    expect(
      EmployeeInputSchema.parse({ ...validInput, classification: ' Niveau II ' }).classification,
    ).toBe('Niveau II');
  });

  it.each(['6900', '690033', '69O03', ''])('refuses the postal code %j', (postalCode) => {
    expect(issuesOf(EmployeeInputSchema, { ...validInput, postalCode })).toEqual([
      { code: 'invalid_format', path: ['postalCode'] },
    ]);
  });

  it('normalizes a NIR typed with spaces and in lowercase', () => {
    expect(EmployeeInputSchema.parse({ ...validInput, nir: '1 85 05 2b 006 084 62' }).nir).toBe(
      CORSICA_2B_NIR,
    );
  });

  it('refuses a NIR whose key is wrong, on the nir field', () => {
    expect(issuesOf(EmployeeInputSchema, { ...validInput, nir: '185057800608490' })).toEqual([
      { code: 'custom', path: ['nir'] },
    ]);
  });

  it.each(['cadre', 'non_cadre'])('accepts the status %s', (status) => {
    expect(EmployeeInputSchema.safeParse({ ...validInput, status }).success).toBe(true);
  });

  it.each(['CDI', 'CDD'])('accepts the contract type %s', (contractType) => {
    expect(EmployeeInputSchema.safeParse({ ...validInput, contractType }).success).toBe(true);
  });

  it('refuses an unknown status or contract type', () => {
    expect(
      issuesOf(EmployeeInputSchema, { ...validInput, status: 'interim', contractType: 'CTT' }),
    ).toEqual([
      { code: 'invalid_value', path: ['status'] },
      { code: 'invalid_value', path: ['contractType'] },
    ]);
  });

  it('accepts a CDD without an exit date', () => {
    expect(
      EmployeeInputSchema.safeParse({ ...validInput, contractType: 'CDD', exitDate: null }).success,
    ).toBe(true);
  });

  describe('dates', () => {
    it.each(['2024-02-30', '02/09/2024', '2024-9-2', ''])('refuses the date %j', (hireDate) => {
      expect(issuesOf(EmployeeInputSchema, { ...validInput, hireDate })).toEqual([
        { code: 'invalid_format', path: ['hireDate'] },
      ]);
    });

    it('accepts an exit date on the hire date', () => {
      expect(
        EmployeeInputSchema.safeParse({ ...validInput, exitDate: validInput.hireDate }).success,
      ).toBe(true);
    });

    it('refuses an exit date before the hire date, on the exitDate field', () => {
      expect(issuesOf(EmployeeInputSchema, { ...validInput, exitDate: '2024-09-01' })).toEqual([
        { code: 'custom', path: ['exitDate'] },
      ]);
    });

    it('accepts an employee who turns 14 on the hire date', () => {
      expect(
        EmployeeInputSchema.safeParse({
          ...validInput,
          birthDate: '2010-09-02',
          hireDate: '2024-09-02',
        }).success,
      ).toBe(true);
    });

    it('refuses an employee under 14 on the hire date, on the birthDate field', () => {
      expect(
        issuesOf(EmployeeInputSchema, {
          ...validInput,
          birthDate: '2010-09-03',
          hireDate: '2024-09-02',
        }),
      ).toEqual([{ code: 'custom', path: ['birthDate'] }]);
    });

    it('reads the 14th birthday of a 29 February birth as 1 March in a common year', () => {
      const born = { ...validInput, birthDate: '2012-02-29' };
      expect(issuesOf(EmployeeInputSchema, { ...born, hireDate: '2026-02-28' })).toEqual([
        { code: 'custom', path: ['birthDate'] },
      ]);
      expect(EmployeeInputSchema.safeParse({ ...born, hireDate: '2026-03-01' }).success).toBe(true);
    });

    it('accepts a birth date on 1900-01-01 and refuses one before', () => {
      expect(
        EmployeeInputSchema.safeParse({ ...validInput, birthDate: '1900-01-01' }).success,
      ).toBe(true);
      expect(issuesOf(EmployeeInputSchema, { ...validInput, birthDate: '1899-12-31' })).toEqual([
        { code: 'too_small', path: ['birthDate'] },
      ]);
    });

    it('never repeats the dates typed in the messages', () => {
      const messages = messagesOf(EmployeeInputSchema, {
        ...validInput,
        birthDate: '2010-09-03',
        exitDate: '2024-09-01',
      });
      expect(messages).toHaveLength(2);
      for (const message of messages) {
        expect(message).not.toMatch(/\d{4}-\d{2}-\d{2}/);
      }
    });

    it('still reports a field error when the cross-field rules cannot be judged', () => {
      expect(
        issuesOf(EmployeeInputSchema, { ...validInput, hireDate: 'x', exitDate: '2024-09-01' }),
      ).toEqual([{ code: 'invalid_format', path: ['hireDate'] }]);
    });
  });

  describe('monthly hours, in hundredths of an hour', () => {
    it('caps them at 227.50 h, 151.67 × 1.5 rounded down', () => {
      expect(MAX_MONTHLY_HOURS).toBe(22_750);
    });

    it.each([1, 15_167, 22_750])('accepts %i', (monthlyHours) => {
      expect(EmployeeInputSchema.parse({ ...validInput, monthlyHours }).monthlyHours).toBe(
        monthlyHours,
      );
    });

    it.each([
      [0, 'too_small'],
      [-100, 'too_small'],
      [22_751, 'too_big'],
      [151.67, 'invalid_type'],
    ])('refuses %d (%s)', (monthlyHours, code) => {
      expect(issuesOf(EmployeeInputSchema, { ...validInput, monthlyHours })).toEqual([
        { code, path: ['monthlyHours'] },
      ]);
    });
  });

  describe('base salary, in cents', () => {
    it('accepts 0', () => {
      expect(EmployeeInputSchema.parse({ ...validInput, baseSalary: 0 }).baseSalary).toBe(0);
    });

    it.each([
      [-1, 'too_small'],
      [1900.5, 'invalid_type'],
      [Number.MAX_SAFE_INTEGER + 1, 'too_big'],
    ])('refuses %d', (baseSalary, code) => {
      expect(issuesOf(EmployeeInputSchema, { ...validInput, baseSalary })).toEqual([
        { code, path: ['baseSalary'] },
      ]);
    });
  });

  describe('PAS rate, in millionths', () => {
    it.each([null, 0, 75_000, 1_000_000])('accepts %j', (pasRate) => {
      expect(EmployeeInputSchema.parse({ ...validInput, pasRate }).pasRate).toBe(pasRate);
    });

    it.each([
      [1_000_001, 'too_big'],
      [-1, 'too_small'],
    ])('refuses %i', (pasRate, code) => {
      expect(issuesOf(EmployeeInputSchema, { ...validInput, pasRate })).toEqual([
        { code, path: ['pasRate'] },
      ]);
    });
  });
});

const storedEmployee = {
  ...validInput,
  id: '0b6f4b7e-0b4a-4c3f-9a55-0f5b8c4b2a11',
  addressLine2: null,
  classification: 'Niveau II',
  exitDate: null,
  monthlyHours: 15_167,
  pasRate: 75_000,
  archivedAt: null,
  createdAt: '2026-12-09T10:00:00.000Z',
  updatedAt: '2026-12-09T10:00:00.000Z',
};

describe('EmployeeSchema', () => {
  it('is the input plus id, archivedAt, createdAt and updatedAt', () => {
    expect(EmployeeSchema.parse(storedEmployee)).toEqual(storedEmployee);
  });

  it('accepts an archived employee', () => {
    const archived = { ...storedEmployee, archivedAt: '2026-12-10T08:30:00.000Z' };
    expect(EmployeeSchema.parse(archived)).toEqual(archived);
  });
});

const listItem = {
  id: storedEmployee.id,
  lastName: 'Martin',
  firstName: 'Julie',
  jobTitle: 'Vendeuse',
  status: 'non_cadre',
  contractType: 'CDI',
  hireDate: '2024-09-02',
  exitDate: null,
  maskedNir: '1 85 05 •• ••• ••• ••',
  archivedAt: null,
};

describe('EmployeeListItemSchema', () => {
  it('carries the masked NIR, never the full one', () => {
    const parsed = EmployeeListItemSchema.parse({ ...listItem, nir: VALID_NIR });
    expect(parsed).toEqual(listItem);
    expect(parsed).not.toHaveProperty('nir');
  });
});

describe('EmployeeListResponseSchema', () => {
  it('pages the list by 20', () => {
    expect(EMPLOYEE_PAGE_SIZE).toBe(20);
    const response = { items: [listItem], page: 1, pageSize: 20, total: 1 };
    expect(EmployeeListResponseSchema.parse(response)).toEqual(response);
  });

  it('refuses another page size', () => {
    expect(
      issuesOf(EmployeeListResponseSchema, { items: [], page: 1, pageSize: 50, total: 0 }),
    ).toEqual([{ code: 'invalid_value', path: ['pageSize'] }]);
  });
});

describe('EmployeeListQuerySchema', () => {
  it('defaults to the first page of the active employees', () => {
    expect(EmployeeListQuerySchema.parse({})).toEqual({ page: 1, archived: false });
  });

  it('reads the query string', () => {
    expect(EmployeeListQuerySchema.parse({ q: '  mart ', page: '3', archived: 'true' })).toEqual({
      q: 'mart',
      page: 3,
      archived: true,
    });
  });

  it("reads archived='false' as false", () => {
    expect(EmployeeListQuerySchema.parse({ archived: 'false' }).archived).toBe(false);
  });

  it.each(['1', '0', 'yes', 'TRUE', ''])('refuses archived=%j', (archived) => {
    expect(issuesOf(EmployeeListQuerySchema, { archived })).toEqual([
      { code: 'invalid_value', path: ['archived'] },
    ]);
  });

  it.each(['0', '-1', '1.5', 'abc'])('refuses page=%j', (page) => {
    expect(issuesOf(EmployeeListQuerySchema, { page })).toHaveLength(1);
    expect(issuesOf(EmployeeListQuerySchema, { page })[0]?.path).toEqual(['page']);
  });

  it('accepts a search of 100 characters and refuses one more', () => {
    expect(EmployeeListQuerySchema.safeParse({ q: 'a'.repeat(100) }).success).toBe(true);
    expect(issuesOf(EmployeeListQuerySchema, { q: 'a'.repeat(101) })).toEqual([
      { code: 'too_big', path: ['q'] },
    ]);
  });
});

describe('EmployeeIdParamSchema', () => {
  it('accepts a uuid and refuses anything else', () => {
    expect(EmployeeIdParamSchema.parse({ id: storedEmployee.id })).toEqual({
      id: storedEmployee.id,
    });
    expect(issuesOf(EmployeeIdParamSchema, { id: '42' })).toEqual([
      { code: 'invalid_format', path: ['id'] },
    ]);
  });
});

describe('SalaryBelowSmicDetailsSchema', () => {
  it('carries the minimum salary, the hourly SMIC and the reference date', () => {
    const details = { minimumSalary: 182_303, smicHourly: 1_202, referenceDate: '2026-03-01' };
    expect(SalaryBelowSmicDetailsSchema.parse(details)).toEqual(details);
  });
});

describe('ApiErrorCodeSchema', () => {
  it.each(['SALARY_BELOW_SMIC', 'EMPLOYEE_NIR_TAKEN', 'EMPLOYEE_ARCHIVED'])(
    'declares %s',
    (code) => {
      expect(ApiErrorCodeSchema.safeParse(code).success).toBe(true);
    },
  );
});

describe('safeguards on the read contracts', () => {
  it('refuses a maskedNir that carries the full NIR', () => {
    expect(issuesOf(EmployeeListItemSchema, { ...listItem, maskedNir: VALID_NIR })).toEqual([
      { code: 'custom', path: ['maskedNir'] },
    ]);
  });

  it('refuses a negative amount in the SMIC error details', () => {
    const details = { minimumSalary: 189_735, smicHourly: 1_251, referenceDate: '2026-12-01' };
    expect(SalaryBelowSmicDetailsSchema.parse(details)).toEqual(details);
    expect(issuesOf(SalaryBelowSmicDetailsSchema, { ...details, minimumSalary: -1 })).toEqual([
      { code: 'too_small', path: ['minimumSalary'] },
    ]);
    expect(issuesOf(SalaryBelowSmicDetailsSchema, { ...details, smicHourly: -1 })).toEqual([
      { code: 'too_small', path: ['smicHourly'] },
    ]);
  });
});

describe('EmployeeInputSchema on a body that is not an object', () => {
  it.each([
    ['null', null],
    ['a string', 'x'],
    ['an array', []],
  ])('fails on %s without throwing', (_case, value) => {
    expect(() => EmployeeInputSchema.safeParse(value)).not.toThrow();
    expect(issuesOf(EmployeeInputSchema, value)).toEqual([{ code: 'invalid_type', path: [] }]);
  });
});
