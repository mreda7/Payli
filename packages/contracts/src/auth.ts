/**
 * Authentication contracts (M0-US2). Sign-up, sign-in and sign-out are Better Auth routes
 * under `/api/auth`; the API validates their bodies with these schemas first, so a bad
 * request gets the usual `VALIDATION_ERROR` with one issue per field.
 */
import { z } from 'zod';

/** Better Auth's default bounds for a password. */
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

/** Legal name of the company created at sign-up (raison sociale). */
export const CompanyLegalNameSchema = z.string().trim().min(1).max(200);

export const SignUpBodySchema = z.object({
  /** Full name of the person signing up. */
  name: z.string().trim().min(1).max(200),
  email: z.email().max(254),
  password: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
  companyName: CompanyLegalNameSchema,
});
export type SignUpBody = z.infer<typeof SignUpBodySchema>;

export const SignInBodySchema = z.object({
  email: z.email().max(254),
  // Not the sign-up rules: an existing password is only compared, never judged.
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  rememberMe: z.boolean().optional(),
});
export type SignInBody = z.infer<typeof SignInBodySchema>;

/** `GET /me`: who the session belongs to, and the tenant every query is scoped to. */
export const MeResponseSchema = z.object({
  userId: z.uuid(),
  companyId: z.uuid(),
});
export type MeResponse = z.infer<typeof MeResponseSchema>;
