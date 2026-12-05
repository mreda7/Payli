import { describe, expect, it } from 'vitest';

import { OnboardingDraftSchema, type OnboardingDraft } from './onboarding-draft.ts';

const EMPTY_DRAFT = {
  step: 'search',
  values: {
    legalName: '',
    siret: '',
    apeCode: '',
    addressLine1: '',
    addressLine2: '',
    postalCode: '',
    city: '',
    idcc: '',
    atMpRate: '',
    firstPayrollDate: '',
  },
  prefilled: [],
  idccChoices: [],
  partial: false,
} satisfies OnboardingDraft;

function issuesOf(value: unknown) {
  return (OnboardingDraftSchema.safeParse(value).error?.issues ?? []).map(({ code, path }) => ({
    code,
    path,
  }));
}

describe('OnboardingDraftSchema', () => {
  it('accepts empty and half-typed values, unchanged', () => {
    const draft = {
      ...EMPTY_DRAFT,
      step: 'summary',
      values: { ...EMPTY_DRAFT.values, siret: ' 732 829', atMpRate: '1,3' },
    };

    expect(OnboardingDraftSchema.parse(draft)).toEqual(draft);
  });

  it('drops unknown keys, a company id included', () => {
    const parsed = OnboardingDraftSchema.parse({ ...EMPTY_DRAFT, companyId: 'other' });

    expect(parsed).not.toHaveProperty('companyId');
  });

  it.each([
    ['legalName', 200],
    ['addressLine1', 200],
    ['city', 100],
    ['siret', 32],
    ['firstPayrollDate', 32],
  ] as const)('refuses %s longer than %i characters', (field, max) => {
    const atMax = { ...EMPTY_DRAFT, values: { ...EMPTY_DRAFT.values, [field]: 'x'.repeat(max) } };
    const tooLong = {
      ...EMPTY_DRAFT,
      values: { ...EMPTY_DRAFT.values, [field]: 'x'.repeat(max + 1) },
    };

    expect(issuesOf(atMax)).toEqual([]);
    expect(issuesOf(tooLong)).toEqual([{ code: 'too_big', path: ['values', field] }]);
  });

  it('refuses an unknown step, an unknown prefilled field and a malformed IDCC', () => {
    expect(
      issuesOf({ ...EMPTY_DRAFT, step: 'done', prefilled: ['nir'], idccChoices: ['84'] }),
    ).toEqual([
      { code: 'invalid_value', path: ['step'] },
      { code: 'invalid_value', path: ['prefilled', 0] },
      { code: 'invalid_format', path: ['idccChoices', 0] },
    ]);
  });

  it('refuses too many IDCC choices', () => {
    const idccChoices = Array.from({ length: 21 }, (_, index) => String(index).padStart(4, '0'));

    expect(issuesOf({ ...EMPTY_DRAFT, idccChoices })).toEqual([
      { code: 'too_big', path: ['idccChoices'] },
    ]);
  });
});
