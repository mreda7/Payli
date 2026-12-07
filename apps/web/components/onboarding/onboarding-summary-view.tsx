'use client';

import type { OnboardingField } from '@payli/contracts';
import {
  AlertCircle,
  Building2,
  Check,
  ChevronLeft,
  Loader2,
  MapPin,
  Pencil,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode, SubmitEvent } from 'react';

import { OnboardingStepper } from '@/components/onboarding/onboarding-stepper';
import { PrefilledMark } from '@/components/onboarding/onboarding-view';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export type SummarySection = 'identity' | 'address' | 'payroll';

export interface SummaryRow {
  field: OnboardingField;
  label: string;
  /** Formatted for display; null when the optional field is empty. */
  value: string | null;
}

export interface OnboardingSummaryViewProps {
  rows: Record<SummarySection, SummaryRow[]>;
  /** Fields that came from the company directory. */
  prefilledFields: ReadonlySet<OnboardingField>;
  onEdit: (section: SummarySection) => void;
  onBack: () => void;
  onSubmit: () => void;
  /** Save in progress: every button is disabled, the submit button shows a spinner. */
  isSubmitting: boolean;
  /** Network or server error, already translated, with a "Réessayer" button. */
  error?: string | undefined;
}

const SECTIONS: readonly SummarySection[] = ['identity', 'address', 'payroll'];

const SECTION_ICONS: Record<SummarySection, ReactNode> = {
  identity: <Building2 className="size-4" aria-hidden="true" />,
  address: <MapPin className="size-4" aria-hidden="true" />,
  payroll: <Wallet className="size-4" aria-hidden="true" />,
};

interface SummarySectionBlockProps {
  section: SummarySection;
  rows: SummaryRow[];
  prefilledFields: ReadonlySet<OnboardingField>;
  disabled: boolean;
  onEdit: (section: SummarySection) => void;
}

function SummarySectionBlock({
  section,
  rows,
  prefilledFields,
  disabled,
  onEdit,
}: SummarySectionBlockProps) {
  const tSections = useTranslations('onboarding.sections');
  const t = useTranslations('onboarding.summary');
  const title = tSections(`${section}.title`);
  const headingId = `summary-${section}`;

  return (
    <section aria-labelledby={headingId} className="overflow-hidden rounded-lg border">
      <div className="flex items-center justify-between gap-3 border-b bg-muted/50 px-4 py-2.5">
        <div className="flex items-center gap-3">
          <span
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"
            aria-hidden="true"
          >
            {SECTION_ICONS[section]}
          </span>
          <h2 id={headingId} className="text-sm font-semibold">
            {title}
          </h2>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={disabled}
          onClick={() => {
            onEdit(section);
          }}
        >
          <Pencil aria-hidden="true" />
          <span aria-hidden="true">{t('edit')}</span>
          <span className="sr-only">{`${t('edit')} ${title}`}</span>
        </Button>
      </div>
      <dl className="divide-y px-4">
        {rows.map((row) => (
          <div
            key={row.field}
            className="flex flex-col gap-1 py-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6"
          >
            <dt className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
              {row.label}
              {prefilledFields.has(row.field) ? <PrefilledMark /> : null}
            </dt>
            <dd
              className={cn(
                'text-sm tabular-nums sm:text-right',
                row.value === null ? 'text-muted-foreground' : 'font-medium text-foreground',
              )}
            >
              {row.value ?? t('notProvided')}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function OnboardingSummaryView({
  rows,
  prefilledFields,
  onEdit,
  onBack,
  onSubmit,
  isSubmitting,
  error,
}: OnboardingSummaryViewProps) {
  const t = useTranslations('onboarding.summary');
  const tForm = useTranslations('onboarding.form');

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isSubmitting) onSubmit();
  }

  return (
    <div className="flex flex-col gap-8">
      <OnboardingStepper current="summary" />
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight text-balance">{t('title')}</h1>
        <p className="text-sm text-pretty text-muted-foreground">{t('description')}</p>
      </div>
      <Card className="gap-6 rounded-lg border p-6 shadow-card ring-0">
        {error ? (
          <Alert variant="destructive">
            <AlertCircle aria-hidden="true" />
            <AlertDescription className="flex flex-col gap-3 text-destructive sm:flex-row sm:items-center sm:justify-between">
              <span>{error}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="self-start"
                disabled={isSubmitting}
                onClick={onSubmit}
              >
                {t('retry')}
              </Button>
            </AlertDescription>
          </Alert>
        ) : null}

        <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-6">
          <div className="flex flex-col gap-4">
            {SECTIONS.map((section) => (
              <SummarySectionBlock
                key={section}
                section={section}
                rows={rows[section]}
                prefilledFields={prefilledFields}
                disabled={isSubmitting}
                onEdit={onEdit}
              />
            ))}
          </div>

          <div className="flex flex-col-reverse gap-2 border-t pt-6 sm:flex-row sm:justify-between">
            <Button
              type="button"
              variant="outline"
              className="h-11 sm:h-10"
              disabled={isSubmitting}
              onClick={onBack}
            >
              <ChevronLeft aria-hidden="true" />
              {tForm('back')}
            </Button>
            <Button
              type="submit"
              className="h-11 sm:h-10"
              disabled={isSubmitting}
              aria-busy={isSubmitting}
            >
              {isSubmitting ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : (
                <Check aria-hidden="true" />
              )}
              {isSubmitting ? t('submitting') : t('submit')}
            </Button>
          </div>

          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="size-4 shrink-0 text-primary" aria-hidden="true" />
            {t('privacy')}
          </p>
        </form>
      </Card>
    </div>
  );
}
