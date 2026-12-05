import type { OnboardingDraft } from '@payli/contracts';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { saveOnboardingDraft } from '@/app/(onboarding)/actions';

/** Pause in typing after which the draft is saved. */
export const DRAFT_SAVE_DEBOUNCE_MS = 800;

/**
 * Keeps the onboarding draft on the server (`PUT /company/onboarding-draft`): right away when
 * the step changes, otherwise after a short pause in typing. The draft the page opened with is
 * not sent back. A failed save is retried with the next change. When a save ends while the
 * draft has changed since it was sent (even back to an earlier value), the latest one follows.
 */
export function useDraftAutosave(draft: OnboardingDraft, enabled: boolean) {
  const json = JSON.stringify(draft);
  const savedJson = useRef(json);
  const lastStep = useRef(draft.step);
  // Bumped by each acknowledged save, so the latest draft is compared with what it saved.
  const [acknowledged, setAcknowledged] = useState(0);
  const { mutate } = useMutation({ mutationFn: saveOnboardingDraft });

  useEffect(() => {
    if (!enabled || json === savedJson.current) return;
    const next = JSON.parse(json) as OnboardingDraft;
    const delay = next.step === lastStep.current ? DRAFT_SAVE_DEBOUNCE_MS : 0;
    lastStep.current = next.step;
    const timer = setTimeout(() => {
      mutate(next, {
        onSuccess: (result) => {
          if (!result.ok) return;
          savedJson.current = json;
          setAcknowledged((count) => count + 1);
        },
      });
    }, delay);
    return () => {
      clearTimeout(timer);
    };
  }, [enabled, json, mutate, acknowledged]);
}
