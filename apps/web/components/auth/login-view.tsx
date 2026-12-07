'use client';

import type { SignInBody } from '@payli/contracts';
import { CircleAlert, Loader2 } from 'lucide-react';
import type { Route } from 'next';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState, type SubmitEvent } from 'react';

import { AuthField } from '@/components/auth/auth-field';
import { AuthModeSwitch } from '@/components/auth/auth-mode-switch';
import { SsoButtons, type SsoProvider } from '@/components/auth/sso-buttons';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';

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
  /** Page to reset a forgotten password; absent until it exists: the link shows, disabled. */
  forgotPasswordHref?: Route | undefined;
  /** Single sign-on; absent until it exists: the buttons show, disabled. */
  onSso?: ((provider: SsoProvider) => void) | undefined;
}

export function LoginView({
  onSubmit,
  isSubmitting,
  error,
  fieldErrors,
  signUpHref,
  forgotPasswordHref,
  onSso,
}: LoginViewProps) {
  const t = useTranslations('auth.login');
  const [values, setValues] = useState<LoginValues>({ email: '', password: '' });
  // Not sent yet: the session length is fixed until the API accepts this choice.
  const [remember, setRemember] = useState(true);

  const setField = (key: keyof LoginValues) => (value: string) => {
    setValues((current) => ({ ...current, [key]: value }));
  };

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit(values);
  }

  const forgotPassword = forgotPasswordHref ? (
    <Link
      href={forgotPasswordHref}
      className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
    >
      {t('forgotPassword')}
    </Link>
  ) : (
    <span className="cursor-not-allowed text-sm text-muted-foreground/60" title={t('comingSoon')}>
      {t('forgotPassword')}
    </span>
  );

  return (
    <div className="flex w-full max-w-sm flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight text-balance">{t('title')}</h1>
        <p className="text-sm text-pretty text-muted-foreground">{t('description')}</p>
      </div>
      <AuthModeSwitch current="login" otherHref={signUpHref} />
      <div className="flex flex-col gap-6">
        <SsoButtons onSelect={onSso} />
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
            labelAction={forgotPassword}
          />
          <label className="flex items-center gap-2.5 text-sm text-muted-foreground">
            <Checkbox
              name="remember"
              checked={remember}
              onCheckedChange={(checked) => {
                setRemember(checked);
              }}
            />
            {t('remember')}
          </label>
          <Button type="submit" size="lg" className="h-10 w-full" disabled={isSubmitting}>
            {isSubmitting ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            {isSubmitting ? t('submitting') : t('submit')}
          </Button>
        </form>
        <p className="text-center text-sm text-muted-foreground">
          {t('noAccount')}{' '}
          {/* `replace`: the log-in and sign-up pages share one history entry, so Back after
              signing in or up never returns to them. */}
          <Link
            href={signUpHref}
            replace
            className="font-medium text-foreground underline underline-offset-4 decoration-border hover:text-primary hover:decoration-primary"
          >
            {t('signUp')}
          </Link>
        </p>
      </div>
    </div>
  );
}
