'use client';

import type { CompanyLookupResult } from '@payli/contracts';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { searchCompanies } from '@/app/(onboarding)/actions';
import {
  OnboardingView,
  type CompanySearchStatus,
  type OnboardingStep,
} from '@/components/onboarding/onboarding-view';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { abortable } from '@/lib/abortable';
import { ApiClientError } from '@/lib/api';
import { describeError } from '@/lib/errors';
import {
  EMPTY_ONBOARDING_VALUES,
  hasPrefillableValues,
  isSearchableQuery,
  LOOKUP_DEBOUNCE_MS,
  MAX_LOOKUP_SUGGESTIONS,
  prefillFromLookup,
  type OnboardingField,
} from '@/lib/onboarding';
import { queryKeys } from '@/lib/query-keys';

const STEP_ORDER: readonly OnboardingStep[] = ['search', 'identity', 'address', 'payroll'];

export function OnboardingContainer() {
  const tErrors = useTranslations('errors');
  const [step, setStep] = useState<OnboardingStep>('search');
  const [query, setQuery] = useState('');
  const [values, setValues] = useState(EMPTY_ONBOARDING_VALUES);
  const [prefilled, setPrefilled] = useState<ReadonlySet<OnboardingField>>(new Set());
  const [idccChoices, setIdccChoices] = useState<string[]>([]);
  const [isPartial, setIsPartial] = useState(false);
  const [pendingReplacement, setPendingReplacement] = useState<CompanyLookupResult | null>(null);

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
      return result.results.slice(0, MAX_LOOKUP_SUGGESTIONS);
    },
    enabled: isSearchableQuery(debouncedQuery),
    // A 503 or a 429 will not pass on retry right away: the user goes on by hand.
    retry: false,
  });

  const isTyping = query.trim() !== debouncedQuery;
  let searchStatus: CompanySearchStatus = 'idle';
  if (isSearchableQuery(query) && (isTyping || lookup.isPending)) searchStatus = 'loading';
  else if (isSearchableQuery(query) && lookup.isError) searchStatus = 'unavailable';
  else if (isSearchableQuery(query) && lookup.isSuccess) searchStatus = 'success';

  function apply(result: CompanyLookupResult, replace: boolean) {
    const next = prefillFromLookup(values, prefilled, result, { replace });
    setValues(next.values);
    setPrefilled(next.prefilled);
    setIdccChoices(next.idccChoices);
    setIsPartial(next.isPartial);
    setPendingReplacement(null);
    setStep('identity');
  }

  function moveBy(offset: 1 | -1) {
    const next = STEP_ORDER[STEP_ORDER.indexOf(step) + offset];
    if (next) setStep(next);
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
      onFieldChange={(field, value) => {
        setValues((current) => ({ ...current, [field]: value }));
        // An edited value no longer comes from the directory.
        setPrefilled((current) => {
          if (!current.has(field)) return current;
          const next = new Set(current);
          next.delete(field);
          return next;
        });
      }}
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
      // The last step leads to the summary and the save, delivered by BON-161.
      onContinue={() => {
        moveBy(1);
      }}
      onBackToSearch={() => {
        setStep('search');
      }}
    />
  );
}
