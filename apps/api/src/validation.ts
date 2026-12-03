import { zValidator } from '@hono/zod-validator';
import type { ValidationIssue } from '@payli/contracts';
import type { ValidationTargets } from 'hono';
import { z } from 'zod';

import { ApiError } from './errors.ts';

// Messages de validation Zod en français pour toute l'API.
z.config(z.locales.fr());

/**
 * `zValidator` avec une réponse 400 au format d'erreur de l'API :
 * `{ error: { code: 'VALIDATION_ERROR', message, details: [{ path, message }] } }`.
 */
export function validate<Target extends keyof ValidationTargets, Schema extends z.ZodType>(
  target: Target,
  schema: Schema,
) {
  return zValidator(target, schema, (result) => {
    if (!result.success) {
      const details: ValidationIssue[] = result.error.issues.map((issue) => ({
        path: issue.path.map((key) => (typeof key === 'symbol' ? String(key) : key)),
        message: issue.message,
      }));
      throw new ApiError(400, 'VALIDATION_ERROR', 'Requête invalide', { details });
    }
  });
}
