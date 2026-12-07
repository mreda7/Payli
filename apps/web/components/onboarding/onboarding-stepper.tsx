import type { OnboardingStep } from '@payli/contracts';
import { useTranslations } from 'next-intl';

import { cn } from '@/lib/utils';

export type StepperStep = Exclude<OnboardingStep, 'search'>;

/** Numbered steps after the directory search. */
export const STEPPER_STEPS: readonly StepperStep[] = ['identity', 'address', 'payroll', 'summary'];

/** Segmented progress bar: one bar per step, filled up to the current one, its name below. */
export function OnboardingStepper({ current }: { current: StepperStep }) {
  const t = useTranslations('onboarding.steps');
  const currentIndex = STEPPER_STEPS.indexOf(current);
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs font-medium text-muted-foreground tabular-nums">
        {t('counter', { current: currentIndex + 1, total: STEPPER_STEPS.length })}
      </p>
      <ol className="grid grid-cols-4 gap-2" aria-label={t('progress')}>
        {STEPPER_STEPS.map((key, index) => {
          const isDone = index < currentIndex;
          const isCurrent = index === currentIndex;
          return (
            <li
              key={key}
              className="flex flex-col gap-2"
              aria-current={isCurrent ? 'step' : undefined}
            >
              <span
                className={cn(
                  'h-1 rounded-full transition-colors',
                  isDone || isCurrent ? 'bg-primary' : 'bg-input',
                )}
                aria-hidden="true"
              />
              <span
                className={cn(
                  'sr-only text-xs sm:not-sr-only',
                  isCurrent ? 'font-medium text-foreground' : 'text-muted-foreground',
                )}
              >
                {t(key)}
                {isDone ? <span className="sr-only"> {t('done')}</span> : null}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
