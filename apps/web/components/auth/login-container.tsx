'use client';

import { SignInBodySchema } from '@payli/contracts';
import type { Route } from 'next';

import { signIn } from '@/app/(auth)/actions';
import { LoginView } from '@/components/auth/login-view';
import { useAuthMutation } from '@/components/auth/use-auth-mutation';

export interface LoginContainerProps {
  /** Page to return to after log-in: the protected page that redirected here. */
  redirectTo: Route;
}

export function LoginContainer({ redirectTo }: LoginContainerProps) {
  const { submit, isSubmitting, error, fieldErrors } = useAuthMutation({
    form: 'login',
    schema: SignInBodySchema,
    action: signIn,
    redirectTo,
  });

  return (
    <LoginView
      onSubmit={submit}
      isSubmitting={isSubmitting}
      error={error}
      fieldErrors={fieldErrors}
      signUpHref="/signup"
    />
  );
}
