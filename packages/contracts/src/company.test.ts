import { describe, expect, it } from 'vitest';

import {
  ApeCodeSchema,
  AtMpRateSchema,
  CompanyInputSchema,
  CompanySchema,
  FirstPayrollDateSchema,
  IdccSchema,
  PostalCodeSchema,
  SiretSchema,
  hasValidLuhnKey,
  isValidSiret,
} from './company.ts';
import { rateFromPercent } from './money.ts';

/** Codes and paths of the issues a value raises, in order. */
function issuesOf(
  schema: {
    safeParse: (value: unknown) => { error?: { issues: { code: string; path: PropertyKey[] }[] } };
  },
  value: unknown,
) {
  return (schema.safeParse(value).error?.issues ?? []).map(({ code, path }) => ({ code, path }));
}

const validInput = {
  legalName: 'Boulangerie Martin SARL',
  siret: '73282932000074',
  apeCode: '1071C',
  addressLine1: '12 rue de la Paix',
  postalCode: '75002',
  city: 'Paris',
  idcc: '0843',
  atMpRate: rateFromPercent('2.21'),
  firstPayrollDate: '2027-01-01',
};

describe('hasValidLuhnKey', () => {
  it.each([
    ['73282932000074', true],
    ['44306184100047', true],
    ['73282932000075', false],
    ['0', true],
    ['18', true],
    ['19', false],
  ])('%s → %s', (digits, expected) => {
    expect(hasValidLuhnKey(digits)).toBe(expected);
  });
});

describe('isValidSiret', () => {
  it('accepts a SIRET with a valid Luhn key', () => {
    expect(isValidSiret('73282932000074')).toBe(true);
  });

  it('refuses a SIRET whose last digit is wrong', () => {
    expect(isValidSiret('73282932000075')).toBe(false);
  });

  it('accepts the head office of La Poste, which has a Luhn key', () => {
    expect(isValidSiret('35600000000048')).toBe(true);
  });

  it('accepts an establishment of La Poste whose digits add up to a multiple of 5', () => {
    expect(hasValidLuhnKey('35600000049837')).toBe(false);
    expect(isValidSiret('35600000049837')).toBe(true);
  });

  it('refuses a number of La Poste that follows neither rule', () => {
    expect(isValidSiret('35600000049838')).toBe(false);
  });

  it('does not apply the La Poste rule to another SIREN', () => {
    // Digits add up to 40, but this is not La Poste and the Luhn key is wrong.
    expect(isValidSiret('35600001049836')).toBe(false);
  });

  it.each(['7328293200007', '732829320000740', '7328293200007A', ''])(
    'refuses %j, which is not 14 digits',
    (value) => {
      expect(isValidSiret(value)).toBe(false);
    },
  );
});

describe('SiretSchema', () => {
  it('removes the spaces of a pasted SIRET', () => {
    expect(SiretSchema.parse(' 732 829 320 00074 ')).toBe('73282932000074');
  });

  it('fails with invalid_format when it is not 14 digits, without a checksum issue', () => {
    expect(issuesOf(SiretSchema, '7328293200007')).toEqual([{ code: 'invalid_format', path: [] }]);
  });

  it('fails with custom when the Luhn key is wrong', () => {
    expect(issuesOf(SiretSchema, '73282932000075')).toEqual([{ code: 'custom', path: [] }]);
  });

  it.each(['73282932000074', '44306184100047', '35600000049837'])('accepts %s', (value) => {
    expect(SiretSchema.parse(value)).toBe(value);
  });

  it.each([
    ['too long', '732829320000740'],
    ['empty', ''],
    ['with a letter', '7328293200007A'],
    ['with dashes', '732-829-320-00074'],
    ['with dots', '732.829.320.00074'],
    ['with a sign', '+7328293200007'],
  ])('fails with invalid_format alone when %s', (_case, value) => {
    expect(issuesOf(SiretSchema, value)).toEqual([{ code: 'invalid_format', path: [] }]);
  });

  it('refuses a SIRET sent as a number', () => {
    expect(issuesOf(SiretSchema, 73282932000074)).toEqual([{ code: 'invalid_type', path: [] }]);
  });
});

describe('ApeCodeSchema', () => {
  it('uppercases and trims the code', () => {
    expect(ApeCodeSchema.parse(' 6201z ')).toBe('6201Z');
  });

  it.each(['0111Z', '1071C', '9609Z'])('accepts %s', (value) => {
    expect(ApeCodeSchema.parse(value)).toBe(value);
  });

  it.each(['62010', '620Z', '62011Z', 'Z6201', '62.01Z', '6201 Z', '', 'É201Z'])(
    'refuses %j',
    (value) => {
      expect(issuesOf(ApeCodeSchema, value)).toEqual([{ code: 'invalid_format', path: [] }]);
    },
  );
});

describe('IdccSchema and PostalCodeSchema', () => {
  it('accept their number of digits', () => {
    expect(IdccSchema.parse('0843')).toBe('0843');
    expect(PostalCodeSchema.parse(' 75002 ')).toBe('75002');
  });

  it('IDCC trims the spaces around the number', () => {
    expect(IdccSchema.parse(' 1486 ')).toBe('1486');
  });

  it.each(['843', '08431', '084A', '08 43', ''])('IDCC refuses %j', (value) => {
    expect(issuesOf(IdccSchema, value)).toEqual([{ code: 'invalid_format', path: [] }]);
  });

  it.each(['7500', '750021', '2A004'])('postal code refuses %s', (value) => {
    expect(issuesOf(PostalCodeSchema, value)).toEqual([{ code: 'invalid_format', path: [] }]);
  });
});

describe('AtMpRateSchema', () => {
  it.each(['0', '2.21', '100'])('accepts %s %%', (percent) => {
    expect(AtMpRateSchema.parse(rateFromPercent(percent))).toBe(rateFromPercent(percent));
  });

  it('refuses a negative rate with too_small', () => {
    expect(issuesOf(AtMpRateSchema, rateFromPercent('-0.0001'))).toEqual([
      { code: 'too_small', path: [] },
    ]);
  });

  it('refuses a rate above 100 % with too_big', () => {
    expect(issuesOf(AtMpRateSchema, rateFromPercent('100.0001'))).toEqual([
      { code: 'too_big', path: [] },
    ]);
  });

  it('refuses a fraction of a millionth', () => {
    expect(issuesOf(AtMpRateSchema, 22_100.5)).toEqual([{ code: 'invalid_type', path: [] }]);
  });
});

describe('FirstPayrollDateSchema', () => {
  it('accepts the first day of a month', () => {
    expect(FirstPayrollDateSchema.parse('2027-01-01')).toBe('2027-01-01');
  });

  it('refuses another day with custom', () => {
    expect(issuesOf(FirstPayrollDateSchema, '2027-01-15')).toEqual([{ code: 'custom', path: [] }]);
  });

  it.each(['2027-13-01', '01/01/2027', '2027-01'])('refuses %s with invalid_format', (value) => {
    expect(issuesOf(FirstPayrollDateSchema, value)[0]).toEqual({
      code: 'invalid_format',
      path: [],
    });
  });
});

describe('CompanyInputSchema', () => {
  it('accepts a complete company and defaults the optional fields to null', () => {
    expect(CompanyInputSchema.parse(validInput)).toEqual({
      ...validInput,
      addressLine2: null,
      headcountOverride: null,
    });
  });

  it('accepts a company without collective agreement', () => {
    expect(CompanyInputSchema.parse({ ...validInput, idcc: null }).idcc).toBeNull();
  });

  it('refuses an IDCC sent as a number, which would lose its leading zero', () => {
    expect(issuesOf(CompanyInputSchema, { ...validInput, idcc: 843 })).toEqual([
      { code: 'invalid_type', path: ['idcc'] },
    ]);
  });

  it('reports one issue per invalid field, on its path', () => {
    const issues = issuesOf(CompanyInputSchema, {
      ...validInput,
      legalName: '  ',
      siret: '73282932000075',
      apeCode: '62010',
      atMpRate: rateFromPercent('101'),
      headcountOverride: -1,
    });

    expect(issues).toEqual([
      { code: 'too_small', path: ['legalName'] },
      { code: 'custom', path: ['siret'] },
      { code: 'invalid_format', path: ['apeCode'] },
      { code: 'too_big', path: ['atMpRate'] },
      { code: 'too_small', path: ['headcountOverride'] },
    ]);
  });

  it('requires every legal field but the second address line, IDCC and headcount', () => {
    const paths = issuesOf(CompanyInputSchema, {}).map(({ path }) => path.join('.'));

    expect(paths).toEqual([
      'legalName',
      'siret',
      'apeCode',
      'addressLine1',
      'postalCode',
      'city',
      'atMpRate',
      'firstPayrollDate',
    ]);
  });
});

describe('CompanySchema', () => {
  it('describes a company just created at sign-up, before onboarding', () => {
    const company = {
      id: '5f1c6f0e-3b9a-4c2e-9d6a-1e2f3a4b5c6d',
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
      updatedAt: '2026-12-05T10:00:00.000Z',
    };

    expect(CompanySchema.parse(company)).toEqual(company);
  });
});
