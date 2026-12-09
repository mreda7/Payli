'use client';

import type { ContractType, EmployeeStatus } from '@payli/contracts';
import { Archive, ChevronLeft, CircleAlert, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, type ReactNode } from 'react';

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
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import type { EmployeeField, EmployeeFormValues } from '@/lib/employee-form';
import { cn } from '@/lib/utils';

/** A field to focus; a new `id` focuses it again after another submit. */
export interface EmployeeFocusRequest {
  field: EmployeeField;
  id: number;
}

export interface EmployeeFormViewProps {
  /** `{firstName} {lastName}` of the file being edited; absent on the creation form. */
  employeeName?: string | undefined;
  /** An archived file is shown read-only, without the submit button. */
  isArchived: boolean;
  values: EmployeeFormValues;
  onFieldChange: (field: EmployeeField, value: string) => void;
  /** Errors by field, already translated: shown under the field, in place of its hint. */
  errors: Partial<Record<string, string>>;
  /** Error that belongs to no field, already translated. */
  error?: string | undefined;
  /** Field that takes the focus: the first invalid one after a submit. */
  focusRequest?: EmployeeFocusRequest | undefined;
  isSaving: boolean;
  onSubmit: () => void;
  /** A way out was taken with unsaved changes: the confirmation is open. */
  isAskingToLeave: boolean;
  onStay: () => void;
  onLeave: () => void;
  /** The file can be archived: an active employee's, not the creation form nor an archived one. */
  canArchive: boolean;
  /** The archive confirmation is open. */
  isAskingToArchive: boolean;
  /** The archive call is running: the confirmation stays open and nothing else is sent. */
  isArchiving: boolean;
  onArchive: () => void;
  onCancelArchive: () => void;
  onConfirmArchive: () => void;
}

type FieldProps = Pick<EmployeeFormViewProps, 'values' | 'onFieldChange' | 'errors'> & {
  disabled: boolean;
  /** A read-only file has nothing to type: no hints. */
  readOnly: boolean;
};

interface FieldShellProps {
  id: string;
  label: ReactNode;
  /** Shown at the right of the label, outside of it: the label stays the field's exact name. */
  aside?: string | undefined;
  hint?: string | undefined;
  error?: string | undefined;
  className?: string | undefined;
  children: ReactNode;
}

function FieldShell({ id, label, aside, hint, error, className, children }: FieldShellProps) {
  const message = error ?? hint;
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div className="flex items-baseline justify-between gap-2">
        {label}
        {aside ? <span className="text-xs text-muted-foreground">{aside}</span> : null}
      </div>
      {children}
      {message ? (
        <p
          id={`${id}-message`}
          className={cn('text-xs', error ? 'text-destructive' : 'text-muted-foreground')}
        >
          {message}
        </p>
      ) : null}
    </div>
  );
}

interface TextFieldProps extends FieldProps {
  field: EmployeeField;
  label: string;
  hint?: string | undefined;
  optional?: boolean;
  type?: 'text' | 'date';
  inputMode?: 'text' | 'numeric' | 'decimal';
  autoComplete?: string;
  /** Unit shown inside the field, at its right. */
  suffix?: string;
  maxLength?: number;
  className?: string;
}

function TextField({
  field,
  label,
  hint,
  optional = false,
  type = 'text',
  inputMode = 'text',
  autoComplete = 'off',
  suffix,
  maxLength,
  className,
  values,
  onFieldChange,
  errors,
  disabled,
  readOnly,
}: TextFieldProps) {
  const t = useTranslations('employees.form');
  const id = useId();
  const error = errors[field];
  const shownHint = readOnly ? undefined : hint;
  return (
    <FieldShell
      id={id}
      label={<Label htmlFor={id}>{label}</Label>}
      aside={optional ? t('optional') : undefined}
      hint={shownHint}
      error={error}
      className={className}
    >
      <div className="relative">
        <Input
          id={id}
          name={field}
          data-field={field}
          type={type}
          inputMode={inputMode}
          autoComplete={autoComplete}
          maxLength={maxLength}
          disabled={disabled}
          aria-required={optional ? undefined : true}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || shownHint ? `${id}-message` : undefined}
          className={cn('h-11 px-3 tabular-nums sm:h-10', suffix && 'pr-9')}
          value={values[field]}
          onChange={(event) => {
            onFieldChange(field, event.target.value);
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

interface ChoiceFieldProps<T extends string> extends FieldProps {
  field: 'status' | 'contractType';
  label: string;
  options: readonly { value: T; label: string }[];
}

function ChoiceField<T extends string>({
  field,
  label,
  options,
  values,
  onFieldChange,
  errors,
  disabled,
}: ChoiceFieldProps<T>) {
  const id = useId();
  const error = errors[field];
  return (
    <FieldShell
      id={id}
      label={
        <span id={`${id}-label`} className="text-md font-medium">
          {label}
        </span>
      }
      error={error}
    >
      <RadioGroup
        data-field={field}
        value={values[field]}
        disabled={disabled}
        aria-labelledby={`${id}-label`}
        aria-required="true"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-message` : undefined}
        onValueChange={(next) => {
          onFieldChange(field, String(next));
        }}
        className="grid-cols-2 gap-2"
      >
        {options.map((option) => (
          <label
            key={option.value}
            className={cn(
              'flex min-h-11 items-center gap-3 rounded-lg border px-3 py-2 text-sm transition-colors has-data-checked:border-primary has-data-checked:bg-primary/5 sm:min-h-10',
              !disabled && 'cursor-pointer hover:bg-muted',
              error && 'border-destructive',
              disabled && 'opacity-50',
            )}
          >
            <RadioGroupItem value={option.value} />
            {option.label}
          </label>
        ))}
      </RadioGroup>
    </FieldShell>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 border-t pt-6 first:border-t-0 first:pt-0">
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function EmployeeFormView({
  employeeName,
  isArchived,
  values,
  onFieldChange,
  errors,
  error,
  focusRequest,
  isSaving,
  onSubmit,
  isAskingToLeave,
  onStay,
  onLeave,
  canArchive,
  isAskingToArchive,
  isArchiving,
  onArchive,
  onCancelArchive,
  onConfirmArchive,
}: EmployeeFormViewProps) {
  const t = useTranslations('employees.form');
  const tArchive = useTranslations('employees.archive');
  // A save and an archiving never run together.
  const isBusy = isSaving || isArchiving;
  const formRef = useRef<HTMLFormElement>(null);
  // Nothing changes while saving: what is sent is what stays on screen.
  const fieldProps: FieldProps = {
    values,
    onFieldChange,
    errors,
    disabled: isArchived || isBusy,
    readOnly: isArchived,
  };

  useEffect(() => {
    if (!focusRequest) return;
    const target = formRef.current?.querySelector<HTMLElement>(
      `[data-field="${focusRequest.field}"]`,
    );
    // A radio group takes the focus on its checked option, or on its first one.
    const radio = target?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]');
    (radio ?? target?.querySelector<HTMLElement>('[role="radio"]') ?? target)?.focus();
  }, [focusRequest]);

  const statuses: { value: EmployeeStatus; label: string }[] = [
    { value: 'non_cadre', label: t('statuses.nonCadre') },
    { value: 'cadre', label: t('statuses.cadre') },
  ];
  const contractTypes: { value: ContractType; label: string }[] = [
    { value: 'CDI', label: t('contractTypes.cdi') },
    { value: 'CDD', label: t('contractTypes.cdd') },
  ];

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <div className="flex max-w-2xl flex-col gap-3">
        <Link
          href="/employees"
          className={cn(
            buttonVariants({ variant: 'ghost', size: 'sm' }),
            '-ml-2 self-start text-muted-foreground',
          )}
        >
          <ChevronLeft aria-hidden="true" />
          {t('back')}
        </Link>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-semibold tracking-tight">
              {employeeName ?? t('createTitle')}
            </h1>
            {/* An archived file has its notice in the card instead. */}
            {isArchived ? null : (
              <p className="text-sm text-muted-foreground">
                {employeeName ? t('editDescription') : t('createDescription')}
              </p>
            )}
          </div>
          {canArchive ? (
            <Button
              type="button"
              variant="outline"
              className="h-11 self-start sm:h-10"
              disabled={isBusy}
              onClick={onArchive}
            >
              <Archive aria-hidden="true" />
              {tArchive('action')}
            </Button>
          ) : null}
        </div>
      </div>

      <Card className="max-w-2xl gap-6 rounded-lg border p-6 shadow-card ring-0">
        {isArchived ? (
          // Neutral like an inactive status: the info tone is below AA on its own tint.
          <Alert className="bg-muted">
            <Archive aria-hidden="true" />
            <AlertDescription className="text-foreground">{t('archivedNotice')}</AlertDescription>
          </Alert>
        ) : null}
        {error ? (
          <Alert variant="destructive">
            <CircleAlert aria-hidden="true" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        <form
          ref={formRef}
          noValidate
          aria-busy={isBusy}
          className="flex flex-col gap-6"
          onSubmit={(event) => {
            event.preventDefault();
            if (!isArchived && !isBusy) onSubmit();
          }}
        >
          <Section title={t('sections.identity')}>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                {...fieldProps}
                field="lastName"
                label={t('lastName')}
                autoComplete="family-name"
                maxLength={100}
              />
              <TextField
                {...fieldProps}
                field="firstName"
                label={t('firstName')}
                autoComplete="given-name"
                maxLength={100}
              />
            </div>
            <TextField
              {...fieldProps}
              field="nir"
              label={t('nir')}
              hint={t('hints.nir')}
              maxLength={21}
            />
            <TextField
              {...fieldProps}
              field="birthDate"
              label={t('birthDate')}
              type="date"
              autoComplete="bday"
              className="sm:w-1/2 sm:pr-2"
            />
          </Section>

          <Section title={t('sections.address')}>
            <TextField
              {...fieldProps}
              field="addressLine1"
              label={t('addressLine1')}
              autoComplete="address-line1"
              maxLength={200}
            />
            <TextField
              {...fieldProps}
              field="addressLine2"
              label={t('addressLine2')}
              optional
              autoComplete="address-line2"
              maxLength={200}
            />
            <div className="grid gap-4 sm:grid-cols-3">
              <TextField
                {...fieldProps}
                field="postalCode"
                label={t('postalCode')}
                inputMode="numeric"
                autoComplete="postal-code"
                maxLength={5}
              />
              <TextField
                {...fieldProps}
                field="city"
                label={t('city')}
                autoComplete="address-level2"
                maxLength={100}
                className="sm:col-span-2"
              />
            </div>
          </Section>

          <Section title={t('sections.contract')}>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                {...fieldProps}
                field="jobTitle"
                label={t('jobTitle')}
                autoComplete="organization-title"
                maxLength={100}
              />
              <TextField
                {...fieldProps}
                field="classification"
                label={t('classification')}
                hint={t('hints.classification')}
                optional
                maxLength={100}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <ChoiceField {...fieldProps} field="status" label={t('status')} options={statuses} />
              <ChoiceField
                {...fieldProps}
                field="contractType"
                label={t('contractType')}
                options={contractTypes}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField {...fieldProps} field="hireDate" label={t('hireDate')} type="date" />
              <TextField
                {...fieldProps}
                field="exitDate"
                label={t('exitDate')}
                type="date"
                optional
              />
            </div>
          </Section>

          <Section title={t('sections.pay')}>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                {...fieldProps}
                field="baseSalary"
                label={t('baseSalary')}
                hint={t('hints.baseSalary')}
                inputMode="decimal"
                suffix="€"
              />
              <TextField
                {...fieldProps}
                field="monthlyHours"
                label={t('monthlyHours')}
                hint={t('hints.monthlyHours')}
                inputMode="decimal"
                suffix="h"
              />
            </div>
            <TextField
              {...fieldProps}
              field="pasRate"
              label={t('pasRate')}
              hint={t('hints.pasRate')}
              optional
              inputMode="decimal"
              suffix="%"
              className="sm:w-1/2 sm:pr-2"
            />
          </Section>

          {isArchived ? null : (
            <div className="flex flex-col-reverse gap-2 border-t pt-6 sm:flex-row sm:justify-end">
              <Link
                href="/employees"
                className={cn(buttonVariants({ variant: 'outline' }), 'h-11 sm:h-10')}
              >
                {t('cancel')}
              </Link>
              <Button type="submit" className="h-11 sm:h-10" disabled={isBusy}>
                {isSaving ? (
                  <>
                    <Loader2 className="animate-spin" aria-hidden="true" />
                    {t('saving')}
                  </>
                ) : (
                  t('submit')
                )}
              </Button>
            </div>
          )}
        </form>
      </Card>

      <AlertDialog
        open={isAskingToLeave}
        onOpenChange={(open) => {
          if (!open) onStay();
        }}
      >
        <AlertDialogContent className="rounded-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>{t('leave.title')}</AlertDialogTitle>
            <AlertDialogDescription>{t('leave.description')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('leave.stay')}</AlertDialogCancel>
            <AlertDialogAction onClick={onLeave}>{t('leave.confirm')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={isAskingToArchive}
        onOpenChange={(open) => {
          // The confirmation stays open until the archive call has answered.
          if (!open && !isArchiving) onCancelArchive();
        }}
      >
        <AlertDialogContent className="rounded-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>{tArchive('title')}</AlertDialogTitle>
            <AlertDialogDescription>{tArchive('description')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isArchiving}>{tArchive('cancel')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={isArchiving}
              onClick={onConfirmArchive}
            >
              {isArchiving ? (
                <>
                  <Loader2 className="animate-spin" aria-hidden="true" />
                  {tArchive('archiving')}
                </>
              ) : (
                tArchive('confirm')
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
