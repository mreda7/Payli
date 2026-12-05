/**
 * Errors of the log-in and sign-up forms. Built on `describeError`, with messages specific to
 * these forms: field-by-field validation, wrong credentials, email not verified yet.
 */
import { AuthErrorReason } from '@payli/contracts';
import { z } from 'zod';

import { ApiClientError } from './api';
import { describeError, type ErrorTranslator } from './errors';

export type AuthForm = 'signUp' | 'login' | 'resend';

export type AuthErrorKey =
  | 'required'
  | 'emailInvalid'
  | 'passwordTooShort'
  | 'passwordTooLong'
  | 'invalidCredentials'
  | 'emailNotVerified';

/** Translator of the `auth.errors` namespace. */
export type AuthErrorTranslator = (key: AuthErrorKey) => string;

export interface AuthFormError {
  /** Global message, only when no field carries the error. */
  message?: string;
  fields: Record<string, string>;
}

/** Messages tailored to a field, by `<field>.<Zod code>`; others use the generic ones. */
const FIELD_MESSAGES: Record<AuthForm, Partial<Record<string, AuthErrorKey>>> = {
  signUp: {
    'name.too_small': 'required',
    'companyName.too_small': 'required',
    'email.invalid_format': 'emailInvalid',
    'password.too_small': 'passwordTooShort',
    'password.too_big': 'passwordTooLong',
  },
  login: {
    'email.invalid_format': 'emailInvalid',
    // At log-in a password is only compared: an empty one is just missing.
    'password.too_small': 'required',
    'password.too_big': 'passwordTooLong',
  },
  resend: {
    'email.invalid_format': 'emailInvalid',
  },
};

/** Same shape as the API's validation details, built from a client-side Zod check. */
export function validationError(error: z.ZodError): ApiClientError {
  const issues = error.issues.map((issue) => ({
    path: issue.path.filter((key) => typeof key !== 'symbol'),
    code: issue.code,
    message: issue.message,
  }));
  return new ApiClientError(400, 'VALIDATION_ERROR', 'Invalid form', issues);
}

const ReasonSchema = z.object({ reason: z.string() });

export function describeAuthError(
  error: unknown,
  form: AuthForm,
  tErrors: ErrorTranslator,
  tAuth: AuthErrorTranslator,
): AuthFormError {
  const { message, fields } = describeError(error, tErrors);
  if (!(error instanceof ApiClientError)) return { message, fields };

  if (form === 'login' && error.status === 401) {
    return { message: tAuth('invalidCredentials'), fields: {} };
  }
  // 403 only once the password is right: the API has just sent a new verification link.
  const reason = ReasonSchema.safeParse(error.details);
  if (
    form === 'login' &&
    reason.success &&
    reason.data.reason === AuthErrorReason.EMAIL_NOT_VERIFIED
  ) {
    return { message: tAuth('emailNotVerified'), fields: {} };
  }

  const issues = z
    .array(z.object({ path: z.array(z.union([z.string(), z.number()])), code: z.string() }))
    .safeParse(error.details);
  if (error.code === 'VALIDATION_ERROR' && issues.success) {
    // Like describeError, the first issue of a field is the one shown.
    const seen = new Set<string>();
    for (const issue of issues.data) {
      const key = issue.path.join('.');
      if (seen.has(key)) continue;
      seen.add(key);
      const specific = FIELD_MESSAGES[form][`${key}.${issue.code}`];
      if (specific) fields[key] = tAuth(specific);
    }
  }
  return Object.keys(fields).length > 0 ? { fields } : { message, fields };
}
