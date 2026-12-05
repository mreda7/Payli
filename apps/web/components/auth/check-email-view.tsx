'use client';

import { CircleAlert, CircleCheck, Clock, Inbox, Loader2, MailCheck, RotateCw } from 'lucide-react';
import type { Route } from 'next';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

export type ResendState = 'idle' | 'sending' | 'sent';

export interface CheckEmailViewProps {
  /** Address typed in the sign-up form. */
  email: string;
  /** Goes back to the sign-up form, with the values kept, to fix the address. */
  onChangeEmail: () => void;
  /** Link to the log-in page. */
  loginHref: Route;
  /** Asks for a new link for `email`. */
  onResend: () => void;
  resendState: ResendState;
  /** Seconds before the next resend is allowed; 0 = allowed now. Counted down by the container. */
  resendCooldown: number;
  /** Global error message, already translated (e.g. too many requests). */
  resendError?: string | undefined;
}

function formatCooldown(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  return `${String(minutes)}:${String(seconds % 60).padStart(2, '0')}`;
}

/**
 * Shown after sign-up, in place of the form. The wording holds whether or not the address
 * already had an account: the API answers the same in both cases.
 */
export function CheckEmailView({
  email,
  onChangeEmail,
  loginHref,
  onResend,
  resendState,
  resendCooldown,
  resendError,
}: CheckEmailViewProps) {
  const t = useTranslations('auth.checkEmail');
  const isSending = resendState === 'sending';
  const isCoolingDown = resendCooldown > 0;
  const emphasis = (chunks: ReactNode) => (
    <span className="font-medium break-all text-foreground">{chunks}</span>
  );
  const address = (chunks: ReactNode) => <span className="font-medium break-all">{chunks}</span>;
  const steps = [
    { icon: Clock, text: t('stepLink') },
    { icon: Inbox, text: t('stepSpam') },
  ];

  return (
    <div className="flex w-full max-w-sm flex-col gap-8">
      <div className="flex flex-col gap-4">
        <span
          className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary"
          aria-hidden="true"
        >
          <MailCheck className="size-6" />
        </span>
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
          <p className="text-sm text-muted-foreground">
            {t.rich('description', { email, b: emphasis })}
          </p>
        </div>
      </div>
      <div className="flex flex-col gap-6">
        <ol className="flex flex-col gap-4 rounded-lg border border-primary/20 bg-primary/5 p-4">
          {steps.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-start gap-3">
              <span
                className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"
                aria-hidden="true"
              >
                <Icon className="size-4" />
              </span>
              <p className="pt-1 text-sm leading-relaxed text-foreground">{text}</p>
            </li>
          ))}
        </ol>
        <div className="flex flex-col gap-3">
          {resendState === 'sent' ? (
            // The icon takes the alert's color: the text keeps the foreground one.
            <Alert role="status" className="border-success/20 bg-success/10 text-success">
              <CircleCheck aria-hidden="true" />
              <AlertDescription className="text-foreground">
                {t.rich('resent', { email, b: address })}
              </AlertDescription>
            </Alert>
          ) : null}
          {resendError ? (
            <Alert variant="destructive">
              <CircleAlert aria-hidden="true" />
              <AlertDescription>{resendError}</AlertDescription>
            </Alert>
          ) : null}
          <Button
            type="button"
            className="w-full"
            onClick={onResend}
            disabled={isSending || isCoolingDown}
          >
            {isSending ? (
              <>
                <Loader2 className="animate-spin" aria-hidden="true" />
                {t('resending')}
              </>
            ) : (
              <>
                <RotateCw aria-hidden="true" />
                {t('resend')}
                {isCoolingDown ? (
                  <span className="tabular-nums">({formatCooldown(resendCooldown)})</span>
                ) : null}
              </>
            )}
          </Button>
          <Button type="button" variant="outline" className="w-full" onClick={onChangeEmail}>
            {t('changeEmail')}
          </Button>
        </div>
        <p className="text-center text-sm text-muted-foreground">
          {t('alreadyConfirmed')}{' '}
          <Link href={loginHref} className="text-primary hover:underline">
            {t('logIn')}
          </Link>
        </p>
      </div>
    </div>
  );
}
