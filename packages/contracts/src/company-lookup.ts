/**
 * Company lookup contracts (M1-US1): `GET /company/lookup?q=…` searches the public company
 * directory (DINUM "Recherche d'entreprises", INSEE Sirene + RNE data) to prefill onboarding.
 * Only active companies are returned.
 */
import { z } from 'zod';

/** Length of `q` once trimmed. */
export const COMPANY_LOOKUP_QUERY_MIN_LENGTH = 3;
export const COMPANY_LOOKUP_QUERY_MAX_LENGTH = 100;

/**
 * Most collective agreements (IDCC) kept per establishment. Establishments rarely declare more
 * than a few; the onboarding draft stores this list, so both contracts share the limit.
 */
export const MAX_IDCC_LIST = 20;

/** `GET /company/lookup` query: a name, a SIREN (9 digits) or a SIRET (14 digits). */
export const CompanyLookupQuerySchema = z.object({
  q: z.string().trim().min(COMPANY_LOOKUP_QUERY_MIN_LENGTH).max(COMPANY_LOOKUP_QUERY_MAX_LENGTH),
});
export type CompanyLookupQuery = z.infer<typeof CompanyLookupQuerySchema>;

/**
 * One establishment found in the directory, ready to prefill `CompanyInput`. For a SIRET search
 * it is the establishment of that SIRET; otherwise the head office.
 *
 * For a company whose data is not public (`partial: true`), the fields INSEE does not publish
 * are null.
 */
export const CompanyLookupResultSchema = z.object({
  siren: z.string().regex(/^\d{9}$/),
  siret: z.string().regex(/^\d{14}$/),
  legalName: z.string().min(1).nullable(),
  /** NAF rev. 2 code without its dot: `10.71C` becomes `1071C`. */
  apeCode: z
    .string()
    .regex(/^\d{4}[A-Z]$/)
    .nullable(),
  apeLabel: z.string().min(1).nullable(),
  addressLine1: z.string().min(1).nullable(),
  postalCode: z
    .string()
    .regex(/^\d{5}$/)
    .nullable(),
  city: z.string().min(1).nullable(),
  /** Collective agreements (IDCC, 4 digits) declared for the establishment; may be empty. */
  idccList: z.array(z.string().regex(/^\d{4}$/)).max(MAX_IDCC_LIST),
  isHeadOffice: z.boolean(),
  /** INSEE headcount range code (`tranche_effectif_salarie`, such as `11`), null if unknown. */
  employeeRange: z.string().min(1).nullable(),
  /** True when the company is not public: only its public fields are filled. */
  partial: z.boolean(),
});
export type CompanyLookupResult = z.infer<typeof CompanyLookupResultSchema>;

/** `GET /company/lookup` response. */
export const CompanyLookupResponseSchema = z.object({
  results: z.array(CompanyLookupResultSchema),
});
export type CompanyLookupResponse = z.infer<typeof CompanyLookupResponseSchema>;
