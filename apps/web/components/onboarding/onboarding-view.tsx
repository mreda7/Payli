'use client';

import type {
  CompanyLookupResult,
  OnboardingField,
  OnboardingFormValues,
  OnboardingStep as DraftStep,
} from '@payli/contracts';
import { BadgeCheck, ChevronLeft, ChevronRight, Info, Search, ShieldCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, type ReactNode, type SubmitEvent } from 'react';

import { CompanySearch, type CompanySearchStatus } from '@/components/onboarding/company-search';
import { OnboardingStepper } from '@/components/onboarding/onboarding-stepper';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { cn } from '@/lib/utils';

export type { CompanySearchStatus };

/** Steps of this view; the summary has its own view. */
export type OnboardingStep = Exclude<DraftStep, 'summary'>;
type FormStepKey = Exclude<OnboardingStep, 'search'>;

export interface OnboardingViewProps {
  step: OnboardingStep;
  query: string;
  onQueryChange: (query: string) => void;
  searchStatus: CompanySearchStatus;
  /** At most 8 results; empty with status 'success' = no result. */
  results: CompanyLookupResult[];
  /** Message for status 'unavailable' (directory down or rate limited), already translated. */
  searchError?: string | undefined;
  onSelectResult: (result: CompanyLookupResult) => void;
  onManualEntry: () => void;
  values: OnboardingFormValues;
  onFieldChange: (field: OnboardingField, value: string) => void;
  /** Fields filled from the directory: they show a discreet "Issu de l'annuaire" mark. */
  prefilledFields: ReadonlySet<OnboardingField>;
  /** IDCC codes of the chosen company when there are several: the user picks one. */
  idccChoices: string[];
  /** The chosen company is not public: a banner asks to fill the rest. */
  isPartial: boolean;
  /** Set when the user picked another company while fields are already filled. */
  pendingReplacement: CompanyLookupResult | null;
  onConfirmReplacement: () => void;
  onCancelReplacement: () => void;
  /** Errors by field, already translated: shown under the field, in place of its help. */
  errors: Partial<Record<OnboardingField, string>>;
  onFieldBlur: (field: OnboardingField) => void;
  /** Field to focus when the step opens (an error found after leaving it, such as a used SIRET). */
  focusField?: OnboardingField | undefined;
  onBack: () => void;
  /** Validates the step and goes on; returns the first invalid field, which gets the focus. */
  onContinue: () => OnboardingField | null;
  onBackToSearch: () => void;
}

export function PrefilledMark() {
  const t = useTranslations('onboarding.form');
  return (
    <span className="flex items-center gap-1 text-xs text-primary">
      <BadgeCheck className="size-3.5" aria-hidden="true" />
      {t('prefilled')}
    </span>
  );
}

interface FieldShellProps {
  id: string;
  label: string;
  labelSuffix?: string | undefined;
  help?: string | undefined;
  error?: string | undefined;
  isPrefilled: boolean;
  className?: string | undefined;
  children: ReactNode;
}

function FieldShell({
  id,
  label,
  labelSuffix,
  help,
  error,
  isPrefilled,
  className,
  children,
}: FieldShellProps) {
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <Label htmlFor={id}>
          {label}
          {labelSuffix ? (
            <span className="font-normal text-muted-foreground"> {labelSuffix}</span>
          ) : null}
        </Label>
        {isPrefilled ? <PrefilledMark /> : null}
      </div>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {error}
        </p>
      ) : help ? (
        <p id={`${id}-help`} className="text-xs text-muted-foreground">
          {help}
        </p>
      ) : null}
    </div>
  );
}

interface TextFieldProps {
  field: OnboardingField;
  label: string;
  labelSuffix?: string;
  help?: string | undefined;
  placeholder?: string;
  type?: 'text' | 'date';
  inputMode: 'text' | 'numeric' | 'decimal';
  autoComplete: string;
  enterKeyHint: 'next' | 'done';
  suffix?: string;
  maxLength?: number;
  className?: string;
  values: OnboardingFormValues;
  prefilledFields: ReadonlySet<OnboardingField>;
  errors: Partial<Record<OnboardingField, string>>;
  focusField?: OnboardingField | undefined;
  onFieldChange: (field: OnboardingField, value: string) => void;
  onFieldBlur: (field: OnboardingField) => void;
}

function TextField({
  field,
  label,
  labelSuffix,
  help,
  placeholder,
  type = 'text',
  inputMode,
  autoComplete,
  enterKeyHint,
  suffix,
  maxLength,
  className,
  values,
  prefilledFields,
  errors,
  focusField,
  onFieldChange,
  onFieldBlur,
}: TextFieldProps) {
  const id = useId();
  const value = values[field];
  const error = errors[field];
  return (
    <FieldShell
      id={id}
      label={label}
      labelSuffix={labelSuffix}
      help={help}
      error={error}
      isPrefilled={prefilledFields.has(field) && value !== ''}
      className={className}
    >
      <div className="relative">
        <Input
          id={id}
          name={field}
          type={type}
          inputMode={inputMode}
          autoComplete={autoComplete}
          enterKeyHint={enterKeyHint}
          placeholder={placeholder}
          maxLength={maxLength}
          // The step opens on the field to fix (no other field takes the focus on mount).
          autoFocus={focusField === field}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : help ? `${id}-help` : undefined}
          className={cn('h-11 bg-card px-3 sm:h-10', suffix && 'pr-8')}
          value={value}
          onChange={(event) => {
            onFieldChange(field, event.target.value);
          }}
          onBlur={() => {
            onFieldBlur(field);
          }}
        />
        {suffix ? (
          <span
            className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground"
            aria-hidden="true"
          >
            {suffix}
          </span>
        ) : null}
      </div>
    </FieldShell>
  );
}

interface IdccChoicesProps {
  choices: string[];
  value: string;
  onChange: (value: string) => void;
}

/** Suggested agreements; the text field under them keeps any other code editable. */
function IdccChoices({ choices, value, onChange }: IdccChoicesProps) {
  const t = useTranslations('onboarding.form');
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span id={`${id}-label`} className="text-sm font-medium">
          {t('idcc')}
        </span>
      </div>
      <RadioGroup
        value={value}
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-help`}
        onValueChange={(next) => {
          onChange(String(next));
        }}
        className="gap-2 sm:grid-cols-3"
      >
        {choices.map((code) => (
          <label
            key={code}
            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border bg-background px-3 py-2 text-sm hover:bg-muted has-data-checked:border-primary has-data-checked:bg-primary/5"
          >
            <RadioGroupItem value={code} />
            <span className="tabular-nums">{t('idccChoice', { code })}</span>
          </label>
        ))}
      </RadioGroup>
      <p id={`${id}-help`} className="text-xs text-muted-foreground">
        {t('idccChoicesHelp')}
      </p>
    </div>
  );
}

function SearchStep({
  query,
  onQueryChange,
  searchStatus,
  results,
  searchError,
  onSelectResult,
  onManualEntry,
}: OnboardingViewProps) {
  const t = useTranslations('onboarding.search');
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight text-balance">{t('title')}</h1>
        <p className="text-sm text-pretty text-muted-foreground">{t('description')}</p>
      </div>
      <CompanySearch
        query={query}
        onQueryChange={onQueryChange}
        status={searchStatus}
        results={results}
        error={searchError}
        onSelect={onSelectResult}
        onManualEntry={onManualEntry}
      />
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <ShieldCheck className="size-4 shrink-0 text-primary" aria-hidden="true" />
        {t('reassurance')}
      </p>
    </div>
  );
}

function FormStep({
  step,
  values,
  onFieldChange,
  prefilledFields,
  idccChoices,
  isPartial,
  errors,
  onFieldBlur,
  focusField,
  onBack,
  onContinue,
  onBackToSearch,
}: OnboardingViewProps & { step: FormStepKey }) {
  const t = useTranslations('onboarding');
  const fieldProps = { values, prefilledFields, errors, focusField, onFieldChange, onFieldBlur };

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const invalid = onContinue();
    const input = invalid ? event.currentTarget.elements.namedItem(invalid) : null;
    if (input instanceof HTMLElement) input.focus();
  }

  return (
    <div className="flex flex-col gap-8">
      <OnboardingStepper current={step} />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight text-balance">
            {t(`sections.${step}.title`)}
          </h1>
          <p className="text-sm text-pretty text-muted-foreground">
            {t(`sections.${step}.description`)}
          </p>
        </div>
        {step === 'identity' ? (
          <Button
            type="button"
            variant="ghost"
            className="text-muted-foreground"
            onClick={onBackToSearch}
          >
            <Search aria-hidden="true" />
            {t('form.changeCompany')}
          </Button>
        ) : null}
      </div>
      <Card className="gap-6 rounded-lg border p-6 shadow-card ring-0">
        {isPartial ? (
          <Alert className="border-info/20 bg-info/10 text-info">
            <Info aria-hidden="true" />
            <AlertDescription className="text-info">{t('form.partial')}</AlertDescription>
          </Alert>
        ) : null}
        <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-6">
          <div className="flex flex-col gap-4">
            {step === 'identity' ? (
              <>
                <TextField
                  {...fieldProps}
                  field="legalName"
                  label={t('form.legalName')}
                  inputMode="text"
                  autoComplete="organization"
                  enterKeyHint="next"
                />
                <TextField
                  {...fieldProps}
                  field="siret"
                  label={t('form.siret')}
                  inputMode="numeric"
                  autoComplete="off"
                  enterKeyHint="next"
                  placeholder="732 829 320 00074"
                  maxLength={17}
                  help={t('form.siretHelp')}
                />
                <TextField
                  {...fieldProps}
                  field="apeCode"
                  label={t('form.apeCode')}
                  inputMode="text"
                  autoComplete="off"
                  enterKeyHint="done"
                  placeholder="1071C"
                  help={t('form.apeCodeHelp')}
                />
              </>
            ) : null}
            {step === 'address' ? (
              <>
                <TextField
                  {...fieldProps}
                  field="addressLine1"
                  label={t('form.addressLine1')}
                  inputMode="text"
                  autoComplete="address-line1"
                  enterKeyHint="next"
                />
                <TextField
                  {...fieldProps}
                  field="addressLine2"
                  label={t('form.addressLine2')}
                  labelSuffix={t('form.optional')}
                  inputMode="text"
                  autoComplete="address-line2"
                  enterKeyHint="next"
                />
                <div className="grid gap-4 sm:grid-cols-3 sm:items-end">
                  <TextField
                    {...fieldProps}
                    field="postalCode"
                    label={t('form.postalCode')}
                    inputMode="numeric"
                    autoComplete="postal-code"
                    enterKeyHint="next"
                  />
                  <TextField
                    {...fieldProps}
                    field="city"
                    label={t('form.city')}
                    inputMode="text"
                    autoComplete="address-level2"
                    enterKeyHint="done"
                    className="sm:col-span-2"
                  />
                </div>
              </>
            ) : null}
            {step === 'payroll' ? (
              <>
                {idccChoices.length > 1 ? (
                  <IdccChoices
                    choices={idccChoices}
                    value={values.idcc}
                    onChange={(value) => {
                      onFieldChange('idcc', value);
                    }}
                  />
                ) : null}
                <TextField
                  {...fieldProps}
                  field="idcc"
                  label={idccChoices.length > 1 ? t('form.idccOther') : t('form.idcc')}
                  inputMode="numeric"
                  autoComplete="off"
                  enterKeyHint="next"
                  placeholder="1517"
                  help={values.idcc === '' ? t('form.idccHelp') : undefined}
                />
                <TextField
                  {...fieldProps}
                  field="atMpRate"
                  label={t('form.atMpRate')}
                  inputMode="decimal"
                  autoComplete="off"
                  enterKeyHint="next"
                  placeholder="1,30"
                  suffix="%"
                  help={t('form.atMpRateHelp')}
                />
                <TextField
                  {...fieldProps}
                  field="firstPayrollDate"
                  label={t('form.firstPayrollDate')}
                  type="date"
                  inputMode="numeric"
                  autoComplete="off"
                  enterKeyHint="done"
                  help={t('form.firstPayrollDateHelp')}
                />
              </>
            ) : null}
          </div>
          <div className="flex flex-col-reverse gap-2 border-t pt-6 sm:flex-row sm:justify-between">
            <Button
              type="button"
              variant="outline"
              className="h-11 sm:h-10"
              onClick={step === 'identity' ? onBackToSearch : onBack}
            >
              <ChevronLeft aria-hidden="true" />
              {t('form.back')}
            </Button>
            <Button type="submit" className="h-11 sm:h-10">
              {t('form.continue')}
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

export function OnboardingView(props: OnboardingViewProps) {
  const { step, pendingReplacement, onConfirmReplacement, onCancelReplacement } = props;
  const t = useTranslations('onboarding.replace');

  return (
    <>
      {step === 'search' ? <SearchStep {...props} /> : <FormStep {...props} step={step} />}
      <AlertDialog
        open={pendingReplacement !== null}
        onOpenChange={(open) => {
          if (!open) onCancelReplacement();
        }}
      >
        <AlertDialogContent className="rounded-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>{t('title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('description', {
                name: pendingReplacement?.legalName ?? t('fallbackName'),
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('keep')}</AlertDialogCancel>
            <AlertDialogAction onClick={onConfirmReplacement}>{t('confirm')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
