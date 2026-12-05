'use client';

import type {
  CompanyInput,
  CompanyLookupResult,
  OnboardingDraftResponse,
  OnboardingField,
  OnboardingFormValues,
  OnboardingStep,
} from '@payli/contracts';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';

import { saveCompany, searchCompanies } from '@/app/(onboarding)/actions';
import {
  OnboardingSummaryView,
  type SummaryRow,
  type SummarySection,
} from '@/components/onboarding/onboarding-summary-view';
import { OnboardingView, type CompanySearchStatus } from '@/components/onboarding/onboarding-view';
import { useDraftAutosave } from '@/components/onboarding/use-draft-autosave';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { abortable } from '@/lib/abortable';
import { ApiClientError } from '@/lib/api';
import { describeCompanyError, isSiretConflict } from '@/lib/company-errors';
import { describeError } from '@/lib/errors';
import {
  EMPTY_ONBOARDING_VALUES,
  formatSiret,
  hasPrefillableValues,
  isSearchableQuery,
  LOOKUP_DEBOUNCE_MS,
  MAX_LOOKUP_SUGGESTIONS,
  prefillFromLookup,
} from '@/lib/onboarding';
import {
  formatPercent,
  parsePercent,
  STEP_FIELDS,
  stepOfField,
  validateOnboarding,
  type OnboardingErrors,
} from '@/lib/onboarding-validation';
import { queryKeys } from '@/lib/query-keys';

const STEP_ORDER: readonly OnboardingStep[] = [
  'search',
  'identity',
  'address',
  'payroll',
  'summary',
];
const SIRET_DIGITS = 14;

type FieldMessages = Partial<Record<OnboardingField, string>>;

/** Messages of `fields` only, in the order of `fields`. */
function pickMessages(messages: FieldMessages, fields: readonly OnboardingField[]): FieldMessages {
  return Object.fromEntries(
    fields.flatMap((field) => (messages[field] ? [[field, messages[field]]] : [])),
  );
}

function omit(messages: FieldMessages, fields: readonly OnboardingField[]): FieldMessages {
  return Object.fromEntries(
    Object.entries(messages).filter(([field]) => !fields.includes(field as OnboardingField)),
  );
}

export function OnboardingContainer({ initialDraft }: { initialDraft: OnboardingDraftResponse }) {
  const t = useTranslations('onboarding');
  const tErrors = useTranslations('errors');
  const tCompany = useTranslations('company.errors');
  const format = useFormatter();
  const router = useRouter();
  const [step, setStep] = useState<OnboardingStep>(initialDraft?.step ?? 'search');
  const [query, setQuery] = useState('');
  const [values, setValues] = useState(initialDraft?.values ?? EMPTY_ONBOARDING_VALUES);
  const [prefilled, setPrefilled] = useState<ReadonlySet<OnboardingField>>(
    () => new Set(initialDraft?.prefilled),
  );
  const [idccChoices, setIdccChoices] = useState(initialDraft?.idccChoices ?? []);
  const [isPartial, setIsPartial] = useState(initialDraft?.partial ?? false);
  const [pendingReplacement, setPendingReplacement] = useState<CompanyLookupResult | null>(null);
  const [errors, setErrors] = useState<FieldMessages>({});
  const [focusField, setFocusField] = useState<OnboardingField>();
  /** Field errors returned by the API, kept while the rejected value is unchanged. */
  const [rejected, setRejected] = useState<
    Partial<Record<OnboardingField, { value: string; message: string }>>
  >({});
  /** Network or unexpected error of the save, shown on the summary with "Réessayer". */
  const [submitError, setSubmitError] = useState<string>();

  const debouncedQuery = useDebouncedValue(query.trim(), LOOKUP_DEBOUNCE_MS);
  const lookup = useQuery({
    queryKey: queryKeys.companyLookup(debouncedQuery),
    // Results are keyed by query: a late answer to an old query never shows for the new one.
    // Leaving a query aborts its signal, so the browser stops waiting for it.
    queryFn: async ({ signal }) => {
      const result = await abortable(searchCompanies(debouncedQuery), signal);
      if (!result.ok) {
        const { status, code, message, details } = result.error;
        throw new ApiClientError(status, code, message, details);
      }
      return result.data.slice(0, MAX_LOOKUP_SUGGESTIONS);
    },
    enabled: isSearchableQuery(debouncedQuery),
    // A 503 or a 429 will not pass on retry right away: the user goes on by hand.
    retry: false,
  });

  const save = useMutation({
    mutationFn: async (input: CompanyInput) => {
      const result = await saveCompany(input);
      if (!result.ok) {
        const { status, code, message, details } = result.error;
        throw new ApiClientError(status, code, message, details);
      }
      return result.data;
    },
    // The refresh purges the client cache: Back to a cached /onboarding would otherwise show the
    // stepper again, without the server redirect of a complete company.
    onSuccess: () => {
      router.replace('/onboarding/success');
      router.refresh();
    },
    onError: (error) => {
      const { message, fields } = isSiretConflict(error)
        ? { message: undefined, fields: { siret: tCompany('siretTaken') } }
        : describeCompanyError(error, tErrors, tCompany);
      // Field errors open their step; anything else stays on the summary.
      if (message !== undefined) {
        setSubmitError(message);
        return;
      }
      const found = pickMessages(fields, Object.keys(EMPTY_ONBOARDING_VALUES) as OnboardingField[]);
      setRejected((current) => ({
        ...current,
        ...Object.fromEntries(
          Object.entries(found).map(([field, text]) => [
            field,
            { value: values[field as OnboardingField], message: text },
          ]),
        ),
      }));
      showErrors(found);
    },
  });

  // Once the company is saved, the API has deleted the draft: nothing must write it back.
  useDraftAutosave(
    { step, values, prefilled: [...prefilled], idccChoices, partial: isPartial },
    !save.isPending && !save.isSuccess,
  );

  const isTyping = query.trim() !== debouncedQuery;
  let searchStatus: CompanySearchStatus = 'idle';
  if (isSearchableQuery(query) && (isTyping || lookup.isPending)) searchStatus = 'loading';
  else if (isSearchableQuery(query) && lookup.isError) searchStatus = 'unavailable';
  else if (isSearchableQuery(query) && lookup.isSuccess) searchStatus = 'success';

  function translate(found: OnboardingErrors): FieldMessages {
    return Object.fromEntries(Object.entries(found).map(([field, key]) => [field, tCompany(key)]));
  }

  /** Opens the step of the first error, on that field. */
  function showErrors(found: FieldMessages) {
    const [first] = Object.keys(found) as OnboardingField[];
    if (!first) return;
    setErrors((current) => ({ ...current, ...found }));
    setFocusField(first);
    setStep(stepOfField(first));
  }

  /** API errors whose rejected value has not changed since. */
  function stillRejected(next: OnboardingFormValues): FieldMessages {
    return Object.fromEntries(
      Object.entries(rejected).flatMap(([field, entry]) =>
        next[field as OnboardingField] === entry.value ? [[field, entry.message]] : [],
      ),
    );
  }

  /** Every error of `next`: a local rule error first, otherwise a still-rejected value. */
  function messagesFor(next: OnboardingFormValues): FieldMessages {
    return { ...stillRejected(next), ...translate(validateOnboarding(next).errors) };
  }

  /** Shows or clears the error of one field, as its value is now. */
  function revalidate(field: OnboardingField, next: OnboardingFormValues) {
    const message = messagesFor(next)[field];
    setErrors((current) => ({
      ...omit(current, [field]),
      ...(message ? { [field]: message } : {}),
    }));
  }

  function apply(result: CompanyLookupResult, replace: boolean) {
    const next = prefillFromLookup(values, prefilled, result, { replace });
    setValues(next.values);
    setPrefilled(next.prefilled);
    setIdccChoices(next.idccChoices);
    setIsPartial(next.isPartial);
    setPendingReplacement(null);
    setErrors({});
    setStep('identity');
  }

  function moveBy(offset: 1 | -1) {
    const next = STEP_ORDER[STEP_ORDER.indexOf(step) + offset];
    setFocusField(undefined);
    if (next) setStep(next);
  }

  function submit() {
    if (save.isPending || save.isSuccess) return;
    setSubmitError(undefined);
    const { input, errors: found } = validateOnboarding(values);
    const pending = stillRejected(values);
    if (!input) showErrors(translate(found));
    // The API already refused these values: sending them again would fail the same way.
    else if (Object.keys(pending).length > 0) showErrors(pending);
    else save.mutate(input);
  }

  function displayValue(field: OnboardingField): string | null {
    const value = values[field].trim();
    if (value === '') return null;
    if (field === 'siret') return formatSiret(value);
    const rate = field === 'atMpRate' ? parsePercent(value) : null;
    if (rate !== null) return formatPercent(rate);
    const date = new Date(`${value}T00:00:00Z`);
    if (field === 'firstPayrollDate' && !Number.isNaN(date.getTime())) {
      return format.dateTime(date, { month: 'long', year: 'numeric', timeZone: 'UTC' });
    }
    return value;
  }

  if (step === 'summary') {
    const rows = Object.fromEntries(
      Object.entries(STEP_FIELDS).map(([section, fields]) => [
        section,
        fields.map((field) => ({ field, label: t(`form.${field}`), value: displayValue(field) })),
      ]),
    ) as Record<SummarySection, SummaryRow[]>;
    return (
      <OnboardingSummaryView
        rows={rows}
        prefilledFields={prefilled}
        onEdit={(section) => {
          setStep(section);
        }}
        onBack={() => {
          moveBy(-1);
        }}
        onSubmit={submit}
        // Still submitting while the router moves on to the success screen.
        isSubmitting={save.isPending || save.isSuccess}
        error={submitError}
      />
    );
  }

  return (
    <OnboardingView
      step={step}
      query={query}
      onQueryChange={setQuery}
      searchStatus={searchStatus}
      results={lookup.data ?? []}
      searchError={lookup.error ? describeError(lookup.error, tErrors).message : undefined}
      onSelectResult={(result) => {
        if (hasPrefillableValues(values)) setPendingReplacement(result);
        else apply(result, false);
      }}
      onManualEntry={() => {
        setStep('identity');
      }}
      values={values}
      onFieldChange={(field, raw) => {
        const value = field === 'siret' ? formatSiret(raw) : raw;
        const next = { ...values, [field]: value };
        setValues(next);
        // A shown error clears as soon as it is fixed; the SIRET key is checked as soon as the
        // 14 digits are typed.
        const isFullSiret = field === 'siret' && value.replace(/\D/g, '').length === SIRET_DIGITS;
        if (errors[field] !== undefined || isFullSiret) revalidate(field, next);
        // An edited value no longer comes from the directory.
        setPrefilled((current) => {
          if (!current.has(field)) return current;
          const nextPrefilled = new Set(current);
          nextPrefilled.delete(field);
          return nextPrefilled;
        });
      }}
      onFieldBlur={(field) => {
        revalidate(field, values);
      }}
      errors={errors}
      focusField={focusField}
      prefilledFields={prefilled}
      idccChoices={idccChoices}
      isPartial={isPartial}
      pendingReplacement={pendingReplacement}
      onConfirmReplacement={() => {
        if (pendingReplacement) apply(pendingReplacement, true);
      }}
      // Keeping one's own values still fills the fields left empty.
      onCancelReplacement={() => {
        if (pendingReplacement) apply(pendingReplacement, false);
      }}
      onBack={() => {
        moveBy(-1);
      }}
      onContinue={() => {
        if (step === 'search') return null;
        const fields = STEP_FIELDS[step];
        const found = pickMessages(messagesFor(values), fields);
        setErrors((current) => ({ ...omit(current, fields), ...found }));
        const [first] = Object.keys(found) as OnboardingField[];
        if (first) return first;
        moveBy(1);
        return null;
      }}
      onBackToSearch={() => {
        setStep('search');
      }}
    />
  );
}
