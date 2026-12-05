'use client';

import type { SignUpBody } from '@payli/contracts';
import { CircleAlert, Loader2 } from 'lucide-react';
import type { Route } from 'next';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState, type SubmitEvent } from 'react';

import { AuthField } from '@/components/auth/auth-field';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

export interface SignUpViewProps {
  onSubmit: (values: SignUpBody) => void;
  isSubmitting: boolean;
  /** Global error message, already translated. */
  error?: string | undefined;
  /** Per-field error messages, already translated. */
  fieldErrors?: Partial<Record<keyof SignUpBody, string>>;
  /** Link to the log-in page. */
  loginHref: Route;
  /** Values to start from, e.g. when coming back to fix the address. */
  defaultValues?: SignUpBody | undefined;
}

export function SignUpView({
  onSubmit,
  isSubmitting,
  error,
  fieldErrors,
  loginHref,
  defaultValues,
}: SignUpViewProps) {
  const t = useTranslations('auth.signUp');
  const [values, setValues] = useState<SignUpBody>(
    defaultValues ?? { name: '', companyName: '', email: '', password: '' },
  );

  const setField = (key: keyof SignUpBody) => (value: string) => {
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
            name="name"
            label={t('name')}
            type="text"
            autoComplete="name"
            placeholder={t('namePlaceholder')}
            value={values.name}
            onChange={setField('name')}
            error={fieldErrors?.name}
          />
          <AuthField
            required
            name="companyName"
            label={t('companyName')}
            type="text"
            autoComplete="organization"
            placeholder={t('companyNamePlaceholder')}
            help={t('companyNameHelp')}
            value={values.companyName}
            onChange={setField('companyName')}
            error={fieldErrors?.companyName}
          />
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
            autoComplete="new-password"
            help={t('passwordHelp')}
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
          {t('hasAccount')}{' '}
          <Link href={loginHref} className="text-primary hover:underline">
            {t('logIn')}
          </Link>
        </p>
      </div>
    </div>
  );
}
