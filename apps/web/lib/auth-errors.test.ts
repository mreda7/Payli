import { ResendVerificationBodySchema, SignInBodySchema, SignUpBodySchema } from '@payli/contracts';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';

import fr from '../messages/fr.json';
import { ApiClientError } from './api';
import { describeAuthError, validationError } from './auth-errors';

const tErrors = createTranslator({ locale: 'fr', messages: fr, namespace: 'errors' });
const tAuth = createTranslator({ locale: 'fr', messages: fr, namespace: 'auth.errors' });

function signUpCheck(values: unknown) {
  const parsed = SignUpBodySchema.safeParse(values);
  if (parsed.success) throw new Error('expected an invalid form');
  return validationError(parsed.error);
}

describe('describeAuthError', () => {
  it('shows each invalid sign-up field under its input, with no global message', () => {
    const error = signUpCheck({
      name: '  ',
      companyName: '',
      email: 'camille@',
      password: 'court',
    });
    expect(describeAuthError(error, 'signUp', tErrors, tAuth)).toEqual({
      fields: {
        name: fr.auth.errors.required,
        companyName: fr.auth.errors.required,
        email: fr.auth.errors.emailInvalid,
        password: fr.auth.errors.passwordTooShort,
      },
    });
  });

  it('asks for a password at log-in when it is empty', () => {
    const parsed = SignInBodySchema.safeParse({
      email: 'camille@boulangerie-martin.fr',
      password: '',
    });
    if (parsed.success) throw new Error('expected an invalid form');
    expect(describeAuthError(validationError(parsed.error), 'login', tErrors, tAuth)).toEqual({
      fields: { password: fr.auth.errors.required },
    });
  });

  it('falls back to the generic message of a Zod code without a tailored one', () => {
    const error = new ApiClientError(400, 'VALIDATION_ERROR', 'Invalid', [
      { path: ['email'], code: 'too_big', message: 'Too big' },
    ]);
    expect(describeAuthError(error, 'signUp', tErrors, tAuth)).toEqual({
      fields: { email: fr.errors.validation.too_big },
    });
  });

  it('says the email is not verified yet on a 403 at log-in, as a global message', () => {
    const error = new ApiClientError(403, 'FORBIDDEN', 'Email not verified', {
      reason: 'EMAIL_NOT_VERIFIED',
    });
    expect(describeAuthError(error, 'login', tErrors, tAuth)).toEqual({
      message: fr.auth.errors.emailNotVerified,
      fields: {},
    });
  });

  it('shows an invalid address under the field of the resend form', () => {
    const parsed = ResendVerificationBodySchema.safeParse({ email: 'camille@' });
    if (parsed.success) throw new Error('expected an invalid form');
    expect(describeAuthError(validationError(parsed.error), 'resend', tErrors, tAuth)).toEqual({
      fields: { email: fr.auth.errors.emailInvalid },
    });
  });

  it('says the credentials are wrong on a 401 at log-in, never "session expired"', () => {
    const error = new ApiClientError(401, 'UNAUTHORIZED', 'Invalid email or password', {
      reason: 'INVALID_EMAIL_OR_PASSWORD',
    });
    expect(describeAuthError(error, 'login', tErrors, tAuth)).toEqual({
      message: fr.auth.errors.invalidCredentials,
      fields: {},
    });
  });

  it('keeps the translated API message for other errors', () => {
    const error = new ApiClientError(429, 'TOO_MANY_REQUESTS', 'Too many requests');
    expect(describeAuthError(error, 'login', tErrors, tAuth)).toEqual({
      message: fr.errors.codes.TOO_MANY_REQUESTS,
      fields: {},
    });
  });

  it('shows the unknown-error message when the API cannot be reached', () => {
    expect(describeAuthError(new TypeError('fetch failed'), 'signUp', tErrors, tAuth)).toEqual({
      message: fr.errors.unknown,
      fields: {},
    });
  });
});
