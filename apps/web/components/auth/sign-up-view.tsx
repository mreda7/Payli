'use client';

import type { SignUpBody } from '@payli/contracts';
import { CircleAlert, Loader2 } from 'lucide-react';
import type { Route } from 'next';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useId, useState, type SubmitEvent } from 'react';

import { AuthField } from '@/components/auth/auth-field';
import { AuthModeSwitch } from '@/components/auth/auth-mode-switch';
import { PasswordStrengthMeter } from '@/components/auth/password-strength-meter';
import { SsoButtons, type SsoProvider } from '@/components/auth/sso-buttons';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';

/** Team size choices, for 1 to 5 employees. */
const TEAM_SIZES = ['one', 'twoToThree', 'fourToFive', 'moreThanFive'] as const;
type TeamSize = (typeof TEAM_SIZES)[number];

export interface SignUpViewProps {
  onSubmit: (values: SignUpBody) => void;
  isSubmitting: boolean;
  /** Global error message, already translated. */
  error?: string | undefined;
  /** Per-field error messages, already translated. */
  fieldErrors?: Partial<Record<keyof SignUpBody, string>>;
  /** Link to the log-in page. */
  loginHref: Route;
  /** Single sign-on; absent until it exists: the buttons show, disabled. */
  onSso?: ((provider: SsoProvider) => void) | undefined;
}

export function SignUpView({
  onSubmit,
  isSubmitting,
  error,
  fieldErrors,
  loginHref,
  onSso,
}: SignUpViewProps) {
  const t = useTranslations('auth.signUp');
  const teamSizeId = useId();
  const termsErrorId = useId();
  const [values, setValues] = useState<SignUpBody>({
    name: '',
    email: '',
    password: '',
  });
  // Asked like on the mockup but not sent yet: the API has no team size. The mockup's company
  // field is left out on purpose: the onboarding asks for the legal name (BON-163).
  const [teamSize, setTeamSize] = useState<TeamSize>('one');
  const [terms, setTerms] = useState(false);
  const [termsError, setTermsError] = useState(false);

  const setField = (key: keyof SignUpBody) => (value: string) => {
    setValues((current) => ({ ...current, [key]: value }));
  };

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!terms) {
      setTermsError(true);
      return;
    }
    onSubmit(values);
  }

  return (
    <div className="flex w-full max-w-sm flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight text-balance">{t('title')}</h1>
        <p className="text-sm text-pretty text-muted-foreground">{t('description')}</p>
      </div>
      <AuthModeSwitch current="signUp" otherHref={loginHref} />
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
            name="email"
            label={t('email')}
            type="email"
            autoComplete="email"
            placeholder={t('emailPlaceholder')}
            value={values.email}
            onChange={setField('email')}
            error={fieldErrors?.email}
          />
          <div className="flex flex-col gap-2">
            <Label htmlFor={teamSizeId}>{t('teamSize')}</Label>
            <select
              id={teamSizeId}
              name="teamSize"
              value={teamSize}
              onChange={(event) => {
                setTeamSize(event.target.value as TeamSize);
              }}
              className="h-10 w-full rounded-lg border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {TEAM_SIZES.map((size) => (
                <option key={size} value={size}>
                  {t(`teamSizes.${size}`)}
                </option>
              ))}
            </select>
          </div>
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
          >
            <PasswordStrengthMeter password={values.password} />
          </AuthField>
          <div className="flex flex-col gap-2">
            <label className="flex items-start gap-2.5 text-sm text-pretty text-muted-foreground">
              <Checkbox
                required
                name="terms"
                className="mt-0.5"
                checked={terms}
                aria-invalid={termsError ? true : undefined}
                aria-describedby={termsError ? termsErrorId : undefined}
                onCheckedChange={(checked) => {
                  setTerms(checked);
                  if (checked) setTermsError(false);
                }}
              />
              {t('terms')}
            </label>
            {termsError ? (
              <p id={termsErrorId} className="text-xs text-destructive">
                {t('termsRequired')}
              </p>
            ) : null}
          </div>
          <Button type="submit" size="lg" className="h-10 w-full" disabled={isSubmitting}>
            {isSubmitting ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            {isSubmitting ? t('submitting') : t('submit')}
          </Button>
        </form>
        <p className="text-center text-sm text-muted-foreground">
          {t('hasAccount')}{' '}
          {/* `replace`: the log-in and sign-up pages share one history entry, so Back after
              signing in or up never returns to them. */}
          <Link
            href={loginHref}
            replace
            className="font-medium text-foreground underline underline-offset-4 decoration-border hover:text-primary hover:decoration-primary"
          >
            {t('logIn')}
          </Link>
        </p>
      </div>
    </div>
  );
}
