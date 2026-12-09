/** Contrats transverses de l'API : format d'erreur et healthcheck. */
import { z } from 'zod';

export const ApiErrorCodeSchema = z.enum([
  'VALIDATION_ERROR',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'TOO_MANY_REQUESTS',
  'SERVICE_UNAVAILABLE',
  // The public company directory behind `GET /company/lookup` cannot answer right now.
  'LOOKUP_UNAVAILABLE',
  // 422: the base salary is below the SMIC for the employee's hours (details:
  // `SalaryBelowSmicDetailsSchema`).
  'SALARY_BELOW_SMIC',
  // 409: an active employee of the company already has this NIR.
  'EMPLOYEE_NIR_TAKEN',
  // 409: the employee is archived and can no longer be changed.
  'EMPLOYEE_ARCHIVED',
  'INTERNAL_ERROR',
]);
export type ApiErrorCode = z.infer<typeof ApiErrorCodeSchema>;

/**
 * Détail d'une erreur de validation. L'API est neutre en langue : le web traduit `code`
 * (code d'erreur Zod : `invalid_type`, `too_small`…). `message` est un repli technique
 * en anglais, jamais affiché tel quel.
 */
export const ValidationIssueSchema = z.object({
  path: z.array(z.union([z.string(), z.number()])),
  code: z.string(),
  message: z.string(),
});
export type ValidationIssue = z.infer<typeof ValidationIssueSchema>;

/** Corps de toute réponse d'erreur : `{ error: { code, message, details? } }`. */
export const ApiErrorBodySchema = z.object({
  error: z.object({
    code: ApiErrorCodeSchema,
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
export type ApiErrorBody = z.infer<typeof ApiErrorBodySchema>;

export const HealthResponseSchema = z.object({
  status: z.literal('ok'),
  db: z.literal('ok'),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
