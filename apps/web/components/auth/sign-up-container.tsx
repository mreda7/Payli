'use client';

import { SignUpBodySchema } from '@payli/contracts';

import { signUp } from '@/app/(auth)/actions';
import { SignUpView } from '@/components/auth/sign-up-view';
import { useAuthMutation } from '@/components/auth/use-auth-mutation';

export function SignUpContainer() {
  // No onboarding yet: a new account lands on the dashboard.
  const { submit, isSubmitting, error, fieldErrors } = useAuthMutation({
    form: 'signUp',
    schema: SignUpBodySchema,
    action: signUp,
    redirectTo: '/',
  });

  return (
    <SignUpView
      onSubmit={submit}
      isSubmitting={isSubmitting}
      error={error}
      fieldErrors={fieldErrors}
      loginHref="/login"
    />
  );
}
