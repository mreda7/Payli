'use client';

import type { Route } from 'next';
import Link from 'next/link';
import { ArrowRight, Check, CheckCircle2, UserPlus } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export interface OnboardingSuccessViewProps {
  legalName: string;
  /** Where "Ajoute ton premier salarié" leads: the dashboard until the employee list exists. */
  nextHref: Route;
}

type NextStepKey = 'company' | 'employees' | 'payroll';
type NextStepState = 'done' | 'current' | 'upcoming';

const NEXT_STEPS: readonly { key: NextStepKey; state: NextStepState }[] = [
  { key: 'company', state: 'done' },
  { key: 'employees', state: 'current' },
  { key: 'payroll', state: 'upcoming' },
];

export function OnboardingSuccessView({ legalName, nextHref }: OnboardingSuccessViewProps) {
  const t = useTranslations('onboarding.success');

  return (
    <Card className="items-center gap-6 rounded-lg border p-6 shadow-card ring-0 sm:px-10 sm:py-10">
      <div className="flex flex-col items-center gap-4 text-center">
        <span
          className="flex size-12 items-center justify-center rounded-full bg-success/10 text-success"
          aria-hidden="true"
        >
          <CheckCircle2 className="size-6" />
        </span>
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight text-balance">{t('title')}</h1>
          <p className="max-w-md text-sm text-muted-foreground text-pretty">
            {t('description', { legalName })}
          </p>
        </div>
      </div>

      <section aria-labelledby="success-next-steps" className="w-full">
        <h2
          id="success-next-steps"
          className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase"
        >
          {t('nextSteps')}
        </h2>
        <ol className="divide-y rounded-lg border">
          {NEXT_STEPS.map(({ key, state }, index) => (
            <li
              key={key}
              aria-current={state === 'current' ? 'step' : undefined}
              className={cn(
                'flex items-center gap-3 px-4 py-3',
                state === 'current' && 'bg-primary/5',
              )}
            >
              <span
                className={cn(
                  'flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums',
                  state === 'done' && 'bg-success/10 text-success',
                  state === 'current' && 'bg-primary/10 text-primary',
                  state === 'upcoming' && 'bg-muted text-muted-foreground',
                )}
                aria-hidden="true"
              >
                {state === 'done' ? <Check className="size-4" /> : index + 1}
              </span>
              <span
                className={cn(
                  'flex-1 text-sm',
                  state === 'upcoming' ? 'text-muted-foreground' : 'font-medium text-foreground',
                )}
              >
                {t(`steps.${key}`)}
              </span>
              <span
                className={cn(
                  'flex items-center gap-1 text-xs',
                  state === 'done' && 'font-medium text-success',
                  state === 'current' && 'font-medium text-primary',
                  state === 'upcoming' && 'text-muted-foreground',
                )}
              >
                {state === 'done' ? <Check className="size-3.5" aria-hidden="true" /> : null}
                {t(`status.${state}`)}
              </span>
            </li>
          ))}
        </ol>
      </section>

      {/* A link, not a Base UI Button: with `nativeButton={false}` it would announce itself as
          a button although it navigates. Same classes, so the same rendering.
          `replace`: Back would otherwise restore /onboarding from the client cache, without
          the server redirect of a complete company, and show the stepper again. */}
      <Link
        href={nextHref}
        replace
        className={cn(buttonVariants(), 'h-11 w-full sm:h-10 sm:w-auto')}
      >
        <UserPlus aria-hidden="true" />
        {t('cta')}
        <ArrowRight aria-hidden="true" />
      </Link>
    </Card>
  );
}
