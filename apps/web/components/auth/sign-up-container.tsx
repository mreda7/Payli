'use client';

import { SignUpBodySchema } from '@payli/contracts';

import { signUp } from '@/app/(auth)/actions';
import { SignUpView } from '@/components/auth/sign-up-view';
import { useAuthMutation } from '@/components/auth/use-auth-mutation';

export function SignUpContainer() {
  // A new company has no legal data yet: the onboarding comes before anything else.
  const { submit, isSubmitting, error, fieldErrors } = useAuthMutation({
    form: 'signUp',
    schema: SignUpBodySchema,
    action: signUp,
    redirectTo: '/onboarding',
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
