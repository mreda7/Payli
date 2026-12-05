/**
 * Onboarding draft contracts (M1-US1): the company onboarding as the user left it, kept on the
 * server so it can be resumed later or on another device. `GET /company/onboarding-draft` reads
 * it, `PUT /company/onboarding-draft` replaces it, and a successful `PUT /company` deletes it.
 *
 * A draft holds values still being typed (half a SIRET, an empty city): every form value is a
 * plain string with a bounded length, never parsed with `CompanyInputSchema`.
 */
import { z } from 'zod';

/** Steps of the onboarding, in order. */
export const OnboardingStepSchema = z.enum(['search', 'identity', 'address', 'payroll', 'summary']);
export type OnboardingStep = z.infer<typeof OnboardingStepSchema>;

/** Longest legal name or address line accepted by `CompanyInputSchema`. */
const LONG_TEXT_MAX_LENGTH = 200;
/** Codes and numbers (SIRET with spaces, postal code, rate, date) are much shorter. */
const SHORT_TEXT_MAX_LENGTH = 32;

const longText = z.string().max(LONG_TEXT_MAX_LENGTH);
const shortText = z.string().max(SHORT_TEXT_MAX_LENGTH);

/** The onboarding form as typed, before parsing with `CompanyInputSchema`. */
export const OnboardingFormValuesSchema = z.object({
  legalName: longText,
  siret: shortText,
  apeCode: shortText,
  addressLine1: longText,
  addressLine2: longText,
  postalCode: shortText,
  city: z.string().max(100),
  idcc: shortText,
  /** AT/MP rate typed in percent, such as "1,30". */
  atMpRate: shortText,
  /** First day of a month, "YYYY-MM-01". */
  firstPayrollDate: shortText,
});
export type OnboardingFormValues = z.infer<typeof OnboardingFormValuesSchema>;

export const OnboardingFieldSchema = OnboardingFormValuesSchema.keyof();
export type OnboardingField = z.infer<typeof OnboardingFieldSchema>;

/** Directory results rarely declare more than a few collective agreements. */
const MAX_IDCC_CHOICES = 20;

/** `PUT /company/onboarding-draft` body. Unknown keys, such as a company id, are dropped. */
export const OnboardingDraftSchema = z.object({
  step: OnboardingStepSchema,
  values: OnboardingFormValuesSchema,
  /** Fields whose value came from the company directory. */
  prefilled: z.array(OnboardingFieldSchema).max(OnboardingFieldSchema.options.length),
  /** Collective agreements (IDCC) offered by the directory when it declares several. */
  idccChoices: z.array(z.string().regex(/^\d{4}$/)).max(MAX_IDCC_CHOICES),
  /** True when the directory result was partial (company data not public). */
  partial: z.boolean(),
});
export type OnboardingDraft = z.infer<typeof OnboardingDraftSchema>;

/** A saved draft: the `PUT` response, and the `GET` response when there is one. */
export const SavedOnboardingDraftSchema = OnboardingDraftSchema.extend({
  updatedAt: z.iso.datetime({ offset: true }),
});
export type SavedOnboardingDraft = z.infer<typeof SavedOnboardingDraftSchema>;

/** `GET /company/onboarding-draft`: the saved draft, or null when there is none. */
export const OnboardingDraftResponseSchema = SavedOnboardingDraftSchema.nullable();
export type OnboardingDraftResponse = z.infer<typeof OnboardingDraftResponseSchema>;
