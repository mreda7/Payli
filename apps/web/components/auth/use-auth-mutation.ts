'use client';

import { useMutation } from '@tanstack/react-query';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { z } from 'zod';

import type { AuthActionResult } from '@/app/(auth)/actions';
import { ApiClientError } from '@/lib/api';
import { describeAuthError, validationError, type AuthForm } from '@/lib/auth-errors';

interface Options<Schema extends z.ZodType> {
  form: AuthForm;
  /** Contract of the form, checked before calling the API for instant field errors. */
  schema: Schema;
  action: (body: z.output<Schema>) => Promise<AuthActionResult>;
  /** Where to go once the session is open. */
  redirectTo?: Route;
  /** Called with the submitted values on success, e.g. when no session is opened. */
  onSuccess?: (values: z.output<Schema>) => void;
}

/** Shared by the sign-up and log-in containers: validate, call the action, translate errors. */
export function useAuthMutation<Schema extends z.ZodType>({
  form,
  schema,
  action,
  redirectTo,
  onSuccess,
}: Options<Schema>) {
  const router = useRouter();
  const tErrors = useTranslations('errors');
  const tAuth = useTranslations('auth.errors');

  const mutation = useMutation({
    mutationFn: async (values: z.input<Schema>) => {
      const parsed = schema.safeParse(values);
      if (!parsed.success) throw validationError(parsed.error);
      const result = await action(parsed.data);
      if (!result.ok) {
        const { status, code, message, details } = result.error;
        throw new ApiClientError(status, code, message, details);
      }
      return parsed.data;
    },
    onSuccess: (values) => {
      onSuccess?.(values);
      if (!redirectTo) return;
      // Server Components (app shell, session) are rendered again with the new cookie.
      router.replace(redirectTo);
      router.refresh();
    },
  });

  const formError = mutation.error
    ? describeAuthError(mutation.error, form, tErrors, tAuth)
    : undefined;

  return {
    submit: mutation.mutate,
    // Stays true while navigating away, so the button cannot be pressed twice.
    isSubmitting: mutation.isPending || (redirectTo !== undefined && mutation.isSuccess),
    reset: mutation.reset,
    error: formError?.message,
    fieldErrors: formError?.fields,
  };
}
