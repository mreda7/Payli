'use client';

import { ResendVerificationBodySchema } from '@payli/contracts';
import { useMutation } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { resendVerification } from '@/app/(auth)/actions';
import type { ResendState } from '@/components/auth/check-email-view';
import { ApiClientError } from '@/lib/api';
import { describeAuthError, validationError } from '@/lib/auth-errors';

/** Seconds to wait between two links: the API rate-limits this route too. */
export const RESEND_COOLDOWN_SECONDS = 60;

/**
 * Asks for a new verification link and counts down before the next one. `initialCooldown` starts
 * the count right away, e.g. just after sign-up, when a link has just been sent.
 */
export function useResendVerification({ initialCooldown = 0 } = {}) {
  const tErrors = useTranslations('errors');
  const tAuth = useTranslations('auth.errors');
  const [cooldown, setCooldown] = useState(initialCooldown);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => {
      setCooldown((seconds) => seconds - 1);
    }, 1_000);
    return () => {
      clearTimeout(timer);
    };
  }, [cooldown]);

  const mutation = useMutation({
    mutationFn: async (email: string) => {
      const parsed = ResendVerificationBodySchema.safeParse({ email });
      if (!parsed.success) throw validationError(parsed.error);
      const result = await resendVerification(parsed.data);
      if (!result.ok) {
        const { status, code, message, details } = result.error;
        throw new ApiClientError(status, code, message, details);
      }
    },
    onSuccess: () => {
      setCooldown(RESEND_COOLDOWN_SECONDS);
    },
  });

  const error = mutation.error
    ? describeAuthError(mutation.error, 'resend', tErrors, tAuth)
    : undefined;
  const state: ResendState = mutation.isPending ? 'sending' : mutation.isSuccess ? 'sent' : 'idle';

  return {
    resend: mutation.mutate,
    state,
    cooldown,
    error: error?.message,
    emailError: error?.fields['email'],
  };
}
