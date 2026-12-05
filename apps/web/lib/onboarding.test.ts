import type { CompanyLookupResult, OnboardingField } from '@payli/contracts';
import { describe, expect, it } from 'vitest';

import {
  EMPTY_ONBOARDING_VALUES,
  formatSiret,
  hasPrefillableValues,
  isSearchableQuery,
  prefillFromLookup,
  splitMatch,
} from './onboarding';

const bakery: CompanyLookupResult = {
  siren: '732829320',
  siret: '73282932000074',
  legalName: 'Boulangerie Martin',
  apeCode: '1071C',
  apeLabel: 'Boulangerie et boulangerie-pâtisserie',
  addressLine1: '12 rue de la Paix',
  postalCode: '75002',
  city: 'Paris',
  idccList: ['1747'],
  isHeadOffice: true,
  employeeRange: '01',
  partial: false,
};

const none = new Set<OnboardingField>();

describe('isSearchableQuery', () => {
  it('needs 3 characters once trimmed', () => {
    expect(isSearchableQuery('ma')).toBe(false);
    expect(isSearchableQuery('  ma  ')).toBe(false);
    expect(isSearchableQuery('mar')).toBe(true);
  });
});

describe('formatSiret', () => {
  it('groups the digits 3-3-3-5', () => {
    expect(formatSiret('73282932000074')).toBe('732 829 320 00074');
  });

  it('masks a SIRET being typed, pasted or over-long', () => {
    expect(formatSiret('7328')).toBe('732 8');
    expect(formatSiret('732829320')).toBe('732 829 320');
    expect(formatSiret(' 732-829.320 00074 ')).toBe('732 829 320 00074');
    expect(formatSiret('7328293200007499')).toBe('732 829 320 00074');
    expect(formatSiret('abc')).toBe('');
  });
});

describe('splitMatch', () => {
  it('ignores case and accents and keeps the original text', () => {
    expect(splitMatch('Pâtisserie Hélène', 'helene')).toEqual({
      before: 'Pâtisserie ',
      match: 'Hélène',
      after: '',
    });
    expect(splitMatch('Boulangerie Martin', 'MART')).toEqual({
      before: 'Boulangerie ',
      match: 'Mart',
      after: 'in',
    });
  });

  it('returns null without a match or with an empty query', () => {
    expect(splitMatch('Boulangerie Martin', 'dupont')).toBeNull();
    expect(splitMatch('Boulangerie Martin', '  ')).toBeNull();
  });
});

describe('prefillFromLookup', () => {
  it('fills an empty form and marks the fields from the directory', () => {
    const { values, prefilled, idccChoices, isPartial } = prefillFromLookup(
      EMPTY_ONBOARDING_VALUES,
      none,
      bakery,
    );
    expect(values).toEqual({
      ...EMPTY_ONBOARDING_VALUES,
      legalName: 'Boulangerie Martin',
      siret: '732 829 320 00074',
      apeCode: '1071C',
      addressLine1: '12 rue de la Paix',
      postalCode: '75002',
      city: 'Paris',
      idcc: '1747',
    });
    expect([...prefilled].sort()).toEqual(
      ['addressLine1', 'apeCode', 'city', 'idcc', 'legalName', 'postalCode', 'siret'].sort(),
    );
    expect(idccChoices).toEqual([]);
    expect(isPartial).toBe(false);
  });

  it('only fills empty fields and never the AT/MP rate nor the first payroll date', () => {
    const typed = {
      ...EMPTY_ONBOARDING_VALUES,
      legalName: 'Martin SARL',
      atMpRate: '1,30',
      firstPayrollDate: '2027-01-01',
    };
    const { values, prefilled } = prefillFromLookup(typed, none, bakery);
    expect(values.legalName).toBe('Martin SARL');
    expect(values.siret).toBe('732 829 320 00074');
    expect(values.atMpRate).toBe('1,30');
    expect(values.firstPayrollDate).toBe('2027-01-01');
    expect(prefilled.has('legalName')).toBe(false);
    expect(prefilled.has('siret')).toBe(true);
  });

  it('replaces every prefillable field when asked, clearing what the result lacks', () => {
    const first = prefillFromLookup(EMPTY_ONBOARDING_VALUES, none, bakery);
    const other: CompanyLookupResult = {
      ...bakery,
      siret: '55210055400013',
      legalName: 'Plomberie Durand',
      addressLine1: null,
      idccList: [],
    };
    const { values, prefilled } = prefillFromLookup(first.values, first.prefilled, other, {
      replace: true,
    });
    expect(values.legalName).toBe('Plomberie Durand');
    expect(values.siret).toBe('552 100 554 00013');
    expect(values.addressLine1).toBe('');
    expect(values.idcc).toBe('');
    expect(prefilled.has('addressLine1')).toBe(false);
    expect(prefilled.has('idcc')).toBe(false);
  });

  it('leaves the IDCC empty and offers the choices when there are several', () => {
    const { values, prefilled, idccChoices } = prefillFromLookup(EMPTY_ONBOARDING_VALUES, none, {
      ...bakery,
      idccList: ['1517', '1505', '3248'],
    });
    expect(values.idcc).toBe('');
    expect(prefilled.has('idcc')).toBe(false);
    expect(idccChoices).toEqual(['1517', '1505', '3248']);
  });

  it('fills only the fields a partial result has', () => {
    const partial: CompanyLookupResult = {
      ...bakery,
      legalName: null,
      addressLine1: null,
      postalCode: null,
      city: null,
      partial: true,
    };
    const { values, prefilled, isPartial } = prefillFromLookup(
      EMPTY_ONBOARDING_VALUES,
      none,
      partial,
    );
    expect(isPartial).toBe(true);
    expect(values.legalName).toBe('');
    expect(values.city).toBe('');
    expect([...prefilled].sort()).toEqual(['apeCode', 'idcc', 'siret']);
  });
});

describe('hasPrefillableValues', () => {
  it('ignores the fields a result never fills', () => {
    expect(hasPrefillableValues(EMPTY_ONBOARDING_VALUES)).toBe(false);
    expect(hasPrefillableValues({ ...EMPTY_ONBOARDING_VALUES, atMpRate: '1,30' })).toBe(false);
    expect(hasPrefillableValues({ ...EMPTY_ONBOARDING_VALUES, city: 'Lyon' })).toBe(true);
  });
});
