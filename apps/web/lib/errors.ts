/**
 * Traduit les erreurs de l'API (neutre en langue) en messages affichables.
 * L'API renvoie des codes : `ApiErrorCode` et, pour la validation, des codes Zod par champ.
 */
import { ValidationIssueSchema, type ApiErrorCode } from '@payli/contracts';
import { z } from 'zod';

import { ApiClientError } from './api';

const VALIDATION_CODES = [
  'invalid_type',
  'too_small',
  'too_big',
  'invalid_format',
  'invalid_value',
  'not_multiple_of',
  'unrecognized_keys',
] as const;
type ValidationCode = (typeof VALIDATION_CODES)[number];

export type ErrorKey =
  'unknown' | `codes.${ApiErrorCode}` | `validation.${ValidationCode}` | 'validation.fallback';

/** Traducteur du namespace `errors` (`useTranslations('errors')`, `getTranslations('errors')`). */
export type ErrorTranslator = (key: ErrorKey) => string;

export interface DisplayError {
  message: string;
  /** Message par champ, indexé par chemin (`"address.zipCode"`). */
  fields: Record<string, string>;
}

function isValidationCode(code: string): code is ValidationCode {
  return (VALIDATION_CODES as readonly string[]).includes(code);
}

export function describeError(error: unknown, t: ErrorTranslator): DisplayError {
  if (!(error instanceof ApiClientError)) {
    return { message: t('unknown'), fields: {} };
  }
  const fields: Record<string, string> = {};
  const issues = z.array(ValidationIssueSchema).safeParse(error.details);
  if (error.code === 'VALIDATION_ERROR' && issues.success) {
    for (const issue of issues.data) {
      const key = issue.path.join('.');
      fields[key] ??= t(
        isValidationCode(issue.code) ? `validation.${issue.code}` : 'validation.fallback',
      );
    }
  }
  return { message: t(`codes.${error.code}`), fields };
}
