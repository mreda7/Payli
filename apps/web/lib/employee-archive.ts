/**
 * Archiving refusals of an employee file, translated from the API code (never from its message).
 */
import { ApiClientError } from './api';
import { describeError, type ErrorTranslator } from './errors';

export interface ArchiveError {
  message: string;
  /** The employee was archived meanwhile (409 `EMPLOYEE_ARCHIVED`): the file is now read-only. */
  alreadyArchived: boolean;
}

export function describeArchiveError(error: unknown, t: ErrorTranslator): ArchiveError {
  return {
    message: describeError(error, t).message,
    alreadyArchived: error instanceof ApiClientError && error.code === 'EMPLOYEE_ARCHIVED',
  };
}
