import { zValidator } from '@hono/zod-validator';
import type { ValidationIssue } from '@payli/contracts';
import type { ValidationTargets } from 'hono';
import type { z } from 'zod';

import { ApiError } from './errors.ts';

/**
 * `zValidator` avec une réponse 400 au format d'erreur de l'API :
 * `{ error: { code: 'VALIDATION_ERROR', message, details: [{ path, code, message }] } }`.
 * Neutre en langue : le web traduit `code` (code d'erreur Zod).
 */
export function validate<Target extends keyof ValidationTargets, Schema extends z.ZodType>(
  target: Target,
  schema: Schema,
) {
  return zValidator(target, schema, (result) => {
    if (!result.success) {
      const details: ValidationIssue[] = result.error.issues.map((issue) => ({
        path: issue.path.map((key) => (typeof key === 'symbol' ? String(key) : key)),
        code: issue.code,
        message: issue.message,
      }));
      throw new ApiError(400, 'VALIDATION_ERROR', 'Requête invalide', { details });
    }
  });
}
