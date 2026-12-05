'use client';

import { useResendVerification } from '@/components/auth/use-resend-verification';
import { VerifyEmailView, type VerifyEmailStatus } from '@/components/auth/verify-email-view';

export interface VerifyEmailContainerProps {
  /** Verified on the server by the page, before rendering. */
  status: VerifyEmailStatus;
}

export function VerifyEmailContainer({ status }: VerifyEmailContainerProps) {
  const { resend, state, error, emailError } = useResendVerification();

  return (
    <VerifyEmailView
      status={status}
      loginHref="/login"
      signUpHref="/signup"
      onResend={resend}
      resendState={state}
      resendError={error}
      emailError={emailError}
    />
  );
}
