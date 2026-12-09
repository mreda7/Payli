/**
 * The SMIC rule of employees (M2-US1-T4), as pure functions: the monthly minimum for the hours
 * typed, to the cent, and the date the SMIC is read at, from an injected clock.
 */
import { SalaryBelowSmicDetailsSchema } from '@payli/contracts';
import { describe, expect, it } from 'vitest';

import { checkSmic, smicMinimumSalary, smicReferenceDate } from './smic.ts';

const SMIC_JAN_2026 = 1_202;
const SMIC_JUN_2026 = 1_231;
const SMIC_DEC_2026 = 1_251;

const ADULT = '1985-05-12';
const DECEMBER = '2026-12-09';

const minimum = (smicHourly: number, monthlyHours: number, birthDate = ADULT, date = DECEMBER) =>
  smicMinimumSalary({ smicHourly, monthlyHours, birthDate, referenceDate: date });

describe('smicMinimumSalary', () => {
  it.each([
    [SMIC_DEC_2026, 189_735],
    [SMIC_JUN_2026, 186_702],
    [SMIC_JAN_2026, 182_303],
  ])('reads 151.67 h as 35 × 52 / 12 h: at %i cents an hour, %i cents', (smic, expected) => {
    expect(minimum(smic, 15_167)).toBe(expected);
  });

  it('reads a part time in thirds of an hour (86.67 h) as 1040 / 12 h', () => {
    expect(minimum(SMIC_DEC_2026, 8_667)).toBe(108_420);
  });

  it('reads a part time in half hours (93.17 h) as 1118 / 12 h, the half cent rounded up', () => {
    expect(minimum(SMIC_DEC_2026, 9_317)).toBe(116_552);
  });

  it('keeps whole hours as typed (100.00 h)', () => {
    expect(minimum(SMIC_DEC_2026, 10_000)).toBe(125_100);
  });

  it('rounds a half cent up (100.50 h at 12.51 €)', () => {
    expect(minimum(SMIC_DEC_2026, 10_050)).toBe(125_726);
  });

  it('keeps hundredths that no twelfth of an hour rounds to (100.01 h)', () => {
    // 12.51 € × 100.01 h = 125 112.51 cents.
    expect(minimum(SMIC_DEC_2026, 10_001)).toBe(125_113);
  });

  it('caps the minimum at the full-time one beyond 151.67 h', () => {
    expect(minimum(SMIC_DEC_2026, 16_900)).toBe(189_735);
    expect(minimum(SMIC_DEC_2026, 22_750)).toBe(189_735);
  });

  it('applies 20 % off before 17 (art. D3231-3 du Code du travail)', () => {
    // 16 on the reference date.
    expect(minimum(SMIC_DEC_2026, 15_167, '2010-01-01')).toBe(151_788);
  });

  it('applies 10 % off from 17 to 18, rounding the half cent up', () => {
    // 189 735 × 0.9 = 170 761.5 cents.
    expect(minimum(SMIC_DEC_2026, 15_167, '2009-06-01')).toBe(170_762);
  });

  it('switches the abatement on the 17th and the 18th birthdays', () => {
    expect(minimum(SMIC_DEC_2026, 15_167, '2009-12-10')).toBe(151_788);
    expect(minimum(SMIC_DEC_2026, 15_167, '2009-12-09')).toBe(170_762);
    expect(minimum(SMIC_DEC_2026, 15_167, '2008-12-10')).toBe(170_762);
    expect(minimum(SMIC_DEC_2026, 15_167, '2008-12-09')).toBe(189_735);
  });
});

describe('checkSmic', () => {
  const rateSet = { constants: { smic_hourly: SMIC_DEC_2026 } };
  const employee = (
    baseSalary: number,
    patch: { monthlyHours?: number; birthDate?: string } = {},
  ) => ({ baseSalary, monthlyHours: 15_167, birthDate: ADULT, ...patch }) as const;

  it('accepts 1 897.35 € and refuses 1 897.34 € at 12.51 € for 151.67 h', () => {
    expect(checkSmic(employee(189_735), DECEMBER, rateSet)).toBeNull();
    expect(checkSmic(employee(189_734), DECEMBER, rateSet)).toEqual({
      minimumSalary: 189_735,
      smicHourly: SMIC_DEC_2026,
      referenceDate: DECEMBER,
    });
  });

  it('accepts a salary just above the minimum, full time and part time', () => {
    expect(checkSmic(employee(189_736), DECEMBER, rateSet)).toBeNull();
    expect(checkSmic(employee(116_553, { monthlyHours: 9_317 }), DECEMBER, rateSet)).toBeNull();
  });

  it('judges a part time against its own minimum', () => {
    expect(checkSmic(employee(116_552, { monthlyHours: 9_317 }), DECEMBER, rateSet)).toBeNull();
    expect(checkSmic(employee(116_551, { monthlyHours: 9_317 }), DECEMBER, rateSet)).toEqual({
      minimumSalary: 116_552,
      smicHourly: SMIC_DEC_2026,
      referenceDate: DECEMBER,
    });
  });

  it('refuses a salary of 0', () => {
    expect(checkSmic(employee(0), DECEMBER, rateSet)?.minimumSalary).toBe(189_735);
  });

  it('accepts a salary of Number.MAX_SAFE_INTEGER without overflowing', () => {
    expect(checkSmic(employee(Number.MAX_SAFE_INTEGER), DECEMBER, rateSet)).toBeNull();
  });

  it('judges a minor against the reduced minimum', () => {
    expect(checkSmic(employee(151_788, { birthDate: '2010-01-01' }), DECEMBER, rateSet)).toBeNull();
    expect(
      checkSmic(employee(151_787, { birthDate: '2010-01-01' }), DECEMBER, rateSet)?.minimumSalary,
    ).toBe(151_788);
  });

  it('returns details that match the contract, without the salary or the hours', () => {
    const details = checkSmic(employee(123_456, { monthlyHours: 15_000 }), DECEMBER, rateSet);
    expect(SalaryBelowSmicDetailsSchema.strict().parse(details)).toEqual(details);
    expect(JSON.stringify(details)).not.toMatch(/123456|15000/);
  });
});

describe('smicReferenceDate', () => {
  const NOW = new Date('2026-12-09T10:00:00.000Z');

  it('takes the hire date when it is in the future', () => {
    expect(smicReferenceDate({ hireDate: '2027-01-15', exitDate: null }, NOW)).toBe('2027-01-15');
  });

  it('takes today when the hire date is past', () => {
    expect(smicReferenceDate({ hireDate: '2024-09-02', exitDate: null }, NOW)).toBe('2026-12-09');
  });

  it('takes the hire date when it is today', () => {
    expect(smicReferenceDate({ hireDate: '2026-12-09', exitDate: null }, NOW)).toBe('2026-12-09');
  });

  it('caps the date at an exit date already past', () => {
    expect(smicReferenceDate({ hireDate: '2026-01-05', exitDate: '2026-05-31' }, NOW)).toBe(
      '2026-05-31',
    );
  });

  it('ignores an exit date still to come', () => {
    expect(smicReferenceDate({ hireDate: '2024-09-02', exitDate: '2027-06-30' }, NOW)).toBe(
      '2026-12-09',
    );
  });

  it('reads today in Europe/Paris, not in UTC', () => {
    // 23:30 UTC on November 30 is already December 1 in Paris (UTC+1).
    const lateNight = new Date('2026-11-30T23:30:00.000Z');
    expect(smicReferenceDate({ hireDate: '2024-09-02', exitDate: null }, lateNight)).toBe(
      '2026-12-01',
    );
    // 22:30 UTC on May 31 is already June 1 in Paris (UTC+2).
    const summerNight = new Date('2026-05-31T22:30:00.000Z');
    expect(smicReferenceDate({ hireDate: '2024-09-02', exitDate: null }, summerNight)).toBe(
      '2026-06-01',
    );
  });
});

describe('smicMinimumSalary at its limits', () => {
  it('keeps 151.66 h as typed and caps 151.68 h at the full-time minimum', () => {
    // 12.51 € × 151.66 h = 189 726.66 cents.
    expect(minimum(SMIC_DEC_2026, 15_166)).toBe(189_727);
    expect(minimum(SMIC_DEC_2026, 15_168)).toBe(189_735);
  });

  it('counts a 29 February birthday on 1 March in a common year', () => {
    const leapling = '2008-02-29';
    expect(minimum(SMIC_DEC_2026, 15_167, leapling, '2025-02-28')).toBe(151_788);
    expect(minimum(SMIC_DEC_2026, 15_167, leapling, '2025-03-01')).toBe(170_762);
    expect(minimum(SMIC_DEC_2026, 15_167, leapling, '2026-02-28')).toBe(170_762);
    expect(minimum(SMIC_DEC_2026, 15_167, leapling, '2026-03-01')).toBe(189_735);
  });
});
