import type { OnboardingStep } from '@payli/contracts';
import { Check } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { cn } from '@/lib/utils';

export type StepperStep = Exclude<OnboardingStep, 'search'>;

/** Numbered steps after the directory search. */
export const STEPPER_STEPS: readonly StepperStep[] = ['identity', 'address', 'payroll', 'summary'];

export function OnboardingStepper({ current }: { current: StepperStep }) {
  const t = useTranslations('onboarding.steps');
  const currentIndex = STEPPER_STEPS.indexOf(current);
  return (
    <div className="flex flex-col gap-2">
      <ol className="flex items-center gap-2" aria-label={t('progress')}>
        {STEPPER_STEPS.map((key, index) => {
          const isDone = index < currentIndex;
          const isCurrent = index === currentIndex;
          const isLast = index === STEPPER_STEPS.length - 1;
          return (
            <li
              key={key}
              className={cn('flex items-center gap-2', !isLast && 'flex-1')}
              aria-current={isCurrent ? 'step' : undefined}
            >
              <span
                className={cn(
                  'flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums',
                  isDone || isCurrent
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'bg-background text-muted-foreground',
                  isCurrent && 'ring-3 ring-primary/20',
                )}
              >
                {isDone ? <Check className="size-4" aria-hidden="true" /> : index + 1}
              </span>
              <span
                className={cn(
                  'sr-only text-sm sm:not-sr-only',
                  isCurrent ? 'font-semibold text-foreground' : 'text-muted-foreground',
                )}
              >
                {t(key)}
                {isDone ? <span className="sr-only"> {t('done')}</span> : null}
              </span>
              {isLast ? null : (
                <span
                  className={cn('h-px flex-1', isDone ? 'bg-primary' : 'bg-border')}
                  aria-hidden="true"
                />
              )}
            </li>
          );
        })}
      </ol>
      <p className="text-xs text-muted-foreground">
        {t('counter', { current: currentIndex + 1, total: STEPPER_STEPS.length })}
      </p>
    </div>
  );
}
