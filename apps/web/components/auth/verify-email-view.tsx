'use client';

import { CircleAlert, CircleCheck, CircleX, Clock, Loader2, type LucideIcon } from 'lucide-react';
import type { Route } from 'next';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState, type SubmitEvent } from 'react';

import { AuthField } from '@/components/auth/auth-field';
import type { ResendState } from '@/components/auth/check-email-view';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export type VerifyEmailStatus = 'verified' | 'expired' | 'invalid';

export interface VerifyEmailViewProps {
  status: VerifyEmailStatus;
  loginHref: Route;
  signUpHref: Route;
  /** Asks for a new link for the typed address (expired / invalid only). */
  onResend: (email: string) => void;
  resendState: ResendState;
  /** Global error message, already translated. */
  resendError?: string | undefined;
  /** Field error for the email input, already translated. */
  emailError?: string | undefined;
}

const STATUS_STYLE: Record<VerifyEmailStatus, { icon: LucideIcon; badge: string }> = {
  verified: { icon: CircleCheck, badge: 'bg-success/10 text-success' },
  expired: { icon: Clock, badge: 'bg-warning/10 text-warning' },
  invalid: { icon: CircleX, badge: 'bg-destructive/10 text-destructive' },
};

/** Result of the link sent by email; an expired or invalid link offers to send a new one. */
export function VerifyEmailView({
  status,
  loginHref,
  signUpHref,
  onResend,
  resendState,
  resendError,
  emailError,
}: VerifyEmailViewProps) {
  const t = useTranslations('auth.verifyEmail');
  const { icon: Icon, badge } = STATUS_STYLE[status];
  const [email, setEmail] = useState('');
  const isSending = resendState === 'sending';

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    onResend(email.trim());
  }

  return (
    <div className="flex w-full max-w-sm flex-col gap-8">
      <div className="flex flex-col gap-4">
        <span
          className={cn('flex size-12 items-center justify-center rounded-full', badge)}
          aria-hidden="true"
        >
          <Icon className="size-6" />
        </span>
        <div className="flex flex-col gap-2" role="status">
          <h1 className="text-2xl font-semibold tracking-tight">{t(`${status}.title`)}</h1>
          <p className="text-sm text-muted-foreground">{t(`${status}.description`)}</p>
        </div>
      </div>
      <div className="flex flex-col gap-6">
        {status === 'verified' ? (
          <Button className="w-full" nativeButton={false} render={<Link href={loginHref} />}>
            {t('logIn')}
          </Button>
        ) : (
          <>
            {resendState === 'sent' ? (
              // The icon takes the alert's color: the text keeps the foreground one.
              <Alert role="status" className="border-success/20 bg-success/10 text-success">
                <CircleCheck aria-hidden="true" />
                <AlertDescription className="text-foreground">{t('sent')}</AlertDescription>
              </Alert>
            ) : (
              <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
                {resendError ? (
                  <Alert variant="destructive">
                    <CircleAlert aria-hidden="true" />
                    <AlertDescription>{resendError}</AlertDescription>
                  </Alert>
                ) : null}
                <AuthField
                  required
                  name="email"
                  label={t('email')}
                  type="email"
                  autoComplete="email"
                  placeholder={t('emailPlaceholder')}
                  value={email}
                  onChange={setEmail}
                  error={emailError}
                />
                <Button type="submit" className="w-full" disabled={isSending}>
                  {isSending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
                  {isSending ? t('submitting') : t('submit')}
                </Button>
              </form>
            )}
            <Button
              variant="outline"
              className="w-full"
              nativeButton={false}
              render={<Link href={loginHref} />}
            >
              {t('logIn')}
            </Button>
          </>
        )}
        {status === 'invalid' ? (
          <p className="text-center text-sm text-muted-foreground">
            {t('noAccount')}{' '}
            <Link href={signUpHref} className="text-primary hover:underline">
              {t('signUp')}
            </Link>
          </p>
        ) : null}
      </div>
    </div>
  );
}
