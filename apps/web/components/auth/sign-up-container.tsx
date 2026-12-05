'use client';

import { SignUpBodySchema, type SignUpBody } from '@payli/contracts';
import { useState } from 'react';

import { signUp } from '@/app/(auth)/actions';
import { CheckEmailView } from '@/components/auth/check-email-view';
import { SignUpView } from '@/components/auth/sign-up-view';
import { useAuthMutation } from '@/components/auth/use-auth-mutation';
import {
  RESEND_COOLDOWN_SECONDS,
  useResendVerification,
} from '@/components/auth/use-resend-verification';

/**
 * Sign-up opens no session: once the form is sent, the page asks to open the link sent by email.
 * The API answers the same whether or not the address already has an account.
 */
export function SignUpContainer() {
  const [submitted, setSubmitted] = useState<SignUpBody | undefined>();
  const [showForm, setShowForm] = useState(true);
  const { submit, isSubmitting, error, fieldErrors, reset } = useAuthMutation({
    form: 'signUp',
    schema: SignUpBodySchema,
    action: signUp,
    onSuccess: (values) => {
      setSubmitted(values);
      setShowForm(false);
    },
  });

  if (!showForm && submitted) {
    return (
      <CheckEmailContainer
        email={submitted.email}
        onChangeEmail={() => {
          reset();
          setShowForm(true);
        }}
      />
    );
  }

  return (
    <SignUpView
      onSubmit={submit}
      isSubmitting={isSubmitting}
      error={error}
      fieldErrors={fieldErrors}
      loginHref="/login"
      defaultValues={submitted}
    />
  );
}

function CheckEmailContainer({
  email,
  onChangeEmail,
}: {
  email: string;
  onChangeEmail: () => void;
}) {
  // A link has just been sent: the first resend waits like the next ones.
  const { resend, state, cooldown, error } = useResendVerification({
    initialCooldown: RESEND_COOLDOWN_SECONDS,
  });

  return (
    <CheckEmailView
      email={email}
      onChangeEmail={onChangeEmail}
      loginHref="/login"
      onResend={() => {
        resend(email);
      }}
      resendState={state}
      resendCooldown={cooldown}
      resendError={error}
    />
  );
}
