'use client';

import type { SignInBody } from '@payli/contracts';
import { CircleAlert, Loader2 } from 'lucide-react';
import type { Route } from 'next';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState, type SubmitEvent } from 'react';

import { AuthField } from '@/components/auth/auth-field';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

export type LoginValues = Pick<SignInBody, 'email' | 'password'>;

export interface LoginViewProps {
  onSubmit: (values: LoginValues) => void;
  isSubmitting: boolean;
  /** Global error message, already translated. */
  error?: string | undefined;
  /** Per-field error messages, already translated. */
  fieldErrors?: Partial<Record<keyof LoginValues, string>>;
  /** Link to the sign-up page. */
  signUpHref: Route;
}

export function LoginView({
  onSubmit,
  isSubmitting,
  error,
  fieldErrors,
  signUpHref,
}: LoginViewProps) {
  const t = useTranslations('auth.login');
  const [values, setValues] = useState<LoginValues>({ email: '', password: '' });

  const setField = (key: keyof LoginValues) => (value: string) => {
    setValues((current) => ({ ...current, [key]: value }));
  };

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit(values);
  }

  return (
    <div className="flex w-full max-w-sm flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
        <p className="text-sm text-muted-foreground">{t('description')}</p>
      </div>
      <div className="flex flex-col gap-6">
        <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
          {error ? (
            <Alert variant="destructive">
              <CircleAlert aria-hidden="true" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
          <AuthField
            required
            name="email"
            label={t('email')}
            type="email"
            autoComplete="email"
            placeholder={t('emailPlaceholder')}
            value={values.email}
            onChange={setField('email')}
            error={fieldErrors?.email}
          />
          <AuthField
            required
            name="password"
            label={t('password')}
            type="password"
            autoComplete="current-password"
            value={values.password}
            onChange={setField('password')}
            error={fieldErrors?.password}
          />
          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            {isSubmitting ? t('submitting') : t('submit')}
          </Button>
        </form>
        <p className="text-center text-sm text-muted-foreground">
          {t('noAccount')}{' '}
          {/* `replace`: the log-in and sign-up pages share one history entry, so Back after
              signing in or up never returns to them. */}
          <Link href={signUpHref} replace className="text-primary hover:underline">
            {t('signUp')}
          </Link>
        </p>
      </div>
    </div>
  );
}
