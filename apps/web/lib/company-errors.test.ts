import { CompanyInputSchema, rateFromPercent } from '@payli/contracts';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';

import fr from '../messages/fr.json';
import { ApiClientError } from './api';
import { validationError } from './auth-errors';
import { describeCompanyError, isSiretConflict } from './company-errors';

const tErrors = createTranslator({ locale: 'fr', messages: fr, namespace: 'errors' });
const tCompany = createTranslator({ locale: 'fr', messages: fr, namespace: 'company.errors' });
const messages = fr.company.errors;

const valid = {
  legalName: 'Boulangerie Martin SARL',
  siret: '73282932000074',
  apeCode: '1071C',
  addressLine1: '12 rue de la Paix',
  postalCode: '75002',
  city: 'Paris',
  atMpRate: rateFromPercent('2.21'),
  firstPayrollDate: '2027-01-01',
};

function check(values: unknown) {
  const parsed = CompanyInputSchema.safeParse(values);
  if (parsed.success) throw new Error('expected an invalid form');
  return describeCompanyError(validationError(parsed.error), tErrors, tCompany);
}

describe('describeCompanyError', () => {
  it('gives every rule of the contract its own French message, under its field', () => {
    expect(
      check({
        ...valid,
        siret: '73282932000075',
        apeCode: '62010',
        idcc: '843',
        postalCode: '7500',
        atMpRate: rateFromPercent('101'),
        headcountOverride: -1,
        firstPayrollDate: '2027-01-15',
      }),
    ).toEqual({
      fields: {
        siret: messages.siretChecksum,
        apeCode: messages.apeCodeFormat,
        idcc: messages.idccFormat,
        postalCode: messages.postalCodeFormat,
        atMpRate: messages.atMpRateRange,
        headcountOverride: messages.headcountInvalid,
        firstPayrollDate: messages.firstPayrollDateNotMonthStart,
      },
    });
  });

  it('tells a SIRET of the wrong length from one with a wrong key', () => {
    expect(check({ ...valid, siret: '7328293200007' }).fields).toEqual({
      siret: messages.siretFormat,
    });
  });

  it('asks for every missing required field', () => {
    const { fields } = check({ legalName: ' ' });

    expect(fields).toEqual({
      legalName: messages.required,
      siret: messages.required,
      apeCode: messages.required,
      addressLine1: messages.required,
      postalCode: messages.required,
      city: messages.required,
      atMpRate: messages.required,
      firstPayrollDate: messages.required,
    });
  });

  it('keeps the global message when the whole body is invalid', () => {
    const error = new ApiClientError(400, 'VALIDATION_ERROR', 'Invalid request', [
      { path: [], code: 'invalid_type', message: 'Expected object' },
    ]);

    expect(describeCompanyError(error, tErrors, tCompany)).toEqual({
      message: fr.errors.codes.VALIDATION_ERROR,
      fields: { '': fr.errors.validation.invalid_type },
    });
  });

  it('keeps the generic message for an error that is not about a field', () => {
    const error = new ApiClientError(503, 'SERVICE_UNAVAILABLE', 'DB down');

    expect(describeCompanyError(error, tErrors, tCompany)).toEqual({
      message: fr.errors.codes.SERVICE_UNAVAILABLE,
      fields: {},
    });
  });
});

describe('isSiretConflict', () => {
  it('recognizes the 409 of PUT /company on the SIRET only', () => {
    const conflict = (details: unknown) => new ApiClientError(409, 'CONFLICT', 'conflict', details);
    expect(isSiretConflict(conflict({ field: 'siret' }))).toBe(true);
    expect(isSiretConflict(conflict({ field: 'legalName' }))).toBe(false);
    expect(isSiretConflict(conflict(undefined))).toBe(false);
    expect(
      isSiretConflict(new ApiClientError(400, 'VALIDATION_ERROR', 'x', { field: 'siret' })),
    ).toBe(false);
    expect(isSiretConflict(new Error('network'))).toBe(false);
  });
});
