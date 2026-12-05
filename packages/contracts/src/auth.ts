/**
 * Authentication contracts (M0-US2). Sign-up, verify-email, sign-in and sign-out are Better Auth routes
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

/**
 * Sign-up answer: always this body, whether the email is new or already has an account, so
 * the answer never tells which. No session is opened: the account is usable once its email
 * is verified through the link sent to it.
 */
export const SignUpResponseSchema = z.object({ status: z.literal('verification_email_sent') });
export type SignUpResponse = z.infer<typeof SignUpResponseSchema>;

/**
 * `POST /api/auth/send-verification-email`: sends a new verification link. Always answers
 * `{ status: 'verification_email_sent' }`, whether the address is unknown, already verified or
 * waiting for verification: only the last one gets an email.
 */
export const ResendVerificationBodySchema = z.object({ email: z.email().max(254) });
export type ResendVerificationBody = z.infer<typeof ResendVerificationBodySchema>;
export const ResendVerificationResponseSchema = SignUpResponseSchema;
export type ResendVerificationResponse = z.infer<typeof ResendVerificationResponseSchema>;

/** `GET /api/auth/verify-email?token=…`: the token comes from the link in the email. */
export const VerifyEmailQuerySchema = z.object({ token: z.string().min(1).max(4096) });
export type VerifyEmailQuery = z.infer<typeof VerifyEmailQuerySchema>;

/** The email is verified (also when it already was). No session is opened. */
export const VerifyEmailResponseSchema = z.object({ status: z.literal('verified') });
export type VerifyEmailResponse = z.infer<typeof VerifyEmailResponseSchema>;

/**
 * `details.reason` of the auth errors the web app tells apart. Sign-in answers 403
 * `EMAIL_NOT_VERIFIED` only once the password is right, and sends a new verification link.
 * Verify-email answers 401 `INVALID_TOKEN` or `TOKEN_EXPIRED`.
 */
export const AuthErrorReason = {
  EMAIL_NOT_VERIFIED: 'EMAIL_NOT_VERIFIED',
  INVALID_TOKEN: 'INVALID_TOKEN',
  TOKEN_EXPIRED: 'TOKEN_EXPIRED',
} as const;
export type AuthErrorReason = (typeof AuthErrorReason)[keyof typeof AuthErrorReason];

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
