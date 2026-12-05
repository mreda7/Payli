import { rate, type OnboardingFormValues } from '@payli/contracts';
import { describe, expect, it } from 'vitest';

import { EMPTY_ONBOARDING_VALUES } from './onboarding';
import {
  formatPercent,
  parsePercent,
  pickErrors,
  STEP_FIELDS,
  stepOfField,
  validateOnboarding,
} from './onboarding-validation';

const complete: OnboardingFormValues = {
  legalName: 'Boulangerie Martin SARL',
  siret: '732 829 320 00074',
  apeCode: '1071c',
  addressLine1: '12 rue des Lilas',
  addressLine2: '',
  postalCode: '69003',
  city: 'Lyon',
  idcc: '',
  atMpRate: '1,30',
  firstPayrollDate: '2027-01-01',
};

describe('parsePercent', () => {
  it('reads a typed percentage as millionths, without floating point', () => {
    expect(parsePercent('1,30')).toBe(13_000);
    expect(parsePercent('1.3 %')).toBe(13_000);
    expect(parsePercent('0,0001')).toBe(1);
    expect(parsePercent('0')).toBe(0);
    expect(parsePercent('100')).toBe(1_000_000);
    expect(parsePercent(' 2,25 ')).toBe(22_500);
  });

  it('rejects anything that is not a number with at most 4 decimals', () => {
    for (const text of ['', 'abc', '1,30001', '-1', '1,2,3', '1 000', ',5', '1%3', '%1', '1%%']) {
      expect(parsePercent(text)).toBeNull();
    }
  });
});

describe('formatPercent', () => {
  it('shows at least 2 decimals and a non-breaking space before %', () => {
    expect(formatPercent(rate(13_000))).toBe('1,30 %');
    expect(formatPercent(rate(0))).toBe('0,00 %');
    expect(formatPercent(rate(12_345))).toBe('1,2345 %');
    expect(formatPercent(rate(12_340))).toBe('1,234 %');
    expect(formatPercent(rate(1_000_000))).toBe('100,00 %');
  });
});

describe('validateOnboarding', () => {
  it('turns complete values into the PUT /company body', () => {
    const { input, errors } = validateOnboarding(complete);
    expect(errors).toEqual({});
    expect(input).toMatchObject({
      siret: '73282932000074',
      apeCode: '1071C',
      addressLine2: null,
      idcc: null,
      atMpRate: 13_000,
      firstPayrollDate: '2027-01-01',
    });
  });

  it('reports every empty required field as required, not as a format error', () => {
    const { input, errors } = validateOnboarding(EMPTY_ONBOARDING_VALUES);
    expect(input).toBeNull();
    expect(errors).toEqual({
      legalName: 'required',
      siret: 'required',
      apeCode: 'required',
      addressLine1: 'required',
      postalCode: 'required',
      city: 'required',
      atMpRate: 'required',
      firstPayrollDate: 'required',
    });
  });

  it('checks the SIRET length, then its Luhn key', () => {
    expect(validateOnboarding({ ...complete, siret: '732 829 320' }).errors).toEqual({
      siret: 'siretFormat',
    });
    expect(validateOnboarding({ ...complete, siret: '732 829 320 00075' }).errors).toEqual({
      siret: 'siretChecksum',
    });
  });

  it('gives each format rule its own message', () => {
    const { errors } = validateOnboarding({
      ...complete,
      apeCode: '107',
      postalCode: '6900',
      idcc: '84',
      atMpRate: 'un virgule trois',
      firstPayrollDate: '2027-01-15',
    });
    expect(errors).toEqual({
      apeCode: 'apeCodeFormat',
      postalCode: 'postalCodeFormat',
      idcc: 'idccFormat',
      atMpRate: 'atMpRateFormat',
      firstPayrollDate: 'firstPayrollDateNotMonthStart',
    });
  });

  it('keeps the AT/MP rate between 0 % and 100 %', () => {
    expect(validateOnboarding({ ...complete, atMpRate: '0' }).errors).toEqual({});
    expect(validateOnboarding({ ...complete, atMpRate: '100,01' }).errors).toEqual({
      atMpRate: 'atMpRateRange',
    });
  });

  it('falls back to a generic message for a rule without its own', () => {
    expect(validateOnboarding({ ...complete, legalName: 'x'.repeat(201) }).errors).toEqual({
      legalName: 'invalid',
    });
  });
});

describe('per-step errors', () => {
  it('keeps only the errors of a step, in its field order', () => {
    const { errors } = validateOnboarding({ ...EMPTY_ONBOARDING_VALUES, idcc: '1' });
    expect(Object.keys(pickErrors(errors, STEP_FIELDS.identity))).toEqual([
      'legalName',
      'siret',
      'apeCode',
    ]);
    expect(pickErrors(errors, STEP_FIELDS.payroll)).toEqual({
      idcc: 'idccFormat',
      atMpRate: 'required',
      firstPayrollDate: 'required',
    });
    expect(pickErrors(validateOnboarding(complete).errors, STEP_FIELDS.address)).toEqual({});
  });

  it('finds the step of each field', () => {
    expect(stepOfField('siret')).toBe('identity');
    expect(stepOfField('city')).toBe('address');
    expect(stepOfField('firstPayrollDate')).toBe('payroll');
  });
});
