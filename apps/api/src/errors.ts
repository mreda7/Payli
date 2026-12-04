import type { ApiErrorBody, ApiErrorCode } from '@payli/contracts';
import type { Context, ErrorHandler, NotFoundHandler } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

/** Erreur métier ou technique à renvoyer telle quelle au client. */
export class ApiError extends Error {
  readonly status: ContentfulStatusCode;
  readonly code: ApiErrorCode;
  readonly details: unknown;

  constructor(
    status: ContentfulStatusCode,
    code: ApiErrorCode,
    message: string,
    options?: { details?: unknown; cause?: unknown },
  ) {
    super(message, { cause: options?.cause });
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = options?.details;
  }
}

const CODE_BY_STATUS: Partial<Record<number, ApiErrorCode>> = {
  400: 'VALIDATION_ERROR',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  422: 'VALIDATION_ERROR',
  429: 'TOO_MANY_REQUESTS',
  503: 'SERVICE_UNAVAILABLE',
};

/** API error code for an HTTP status; INTERNAL_ERROR when none matches. */
export function codeForStatus(status: number): ApiErrorCode {
  return CODE_BY_STATUS[status] ?? 'INTERNAL_ERROR';
}

function errorResponse(
  c: Context,
  status: ContentfulStatusCode,
  code: ApiErrorCode,
  message: string,
  details?: unknown,
) {
  const body: ApiErrorBody = {
    error: details === undefined ? { code, message } : { code, message, details },
  };
  return c.json(body, status);
}

/** Handler global : toute erreur sort au format `{ error: { code, message, details? } }`. */
export const errorHandler: ErrorHandler = (err, c) => {
  if (err instanceof ApiError) {
    return errorResponse(c, err.status, err.code, err.message, err.details);
  }
  if (err instanceof HTTPException) {
    // Erreurs levées par Hono lui-même, par exemple un corps JSON mal formé (400).
    return errorResponse(
      c,
      err.status,
      codeForStatus(err.status),
      err.message || 'Requête refusée',
    );
  }
  // Erreur inattendue : on la journalise, sans exposer son message au client.
  console.error('Erreur non gérée', err);
  return errorResponse(c, 500, 'INTERNAL_ERROR', 'Erreur interne du serveur');
};

export const notFoundHandler: NotFoundHandler = (c) =>
  errorResponse(c, 404, 'NOT_FOUND', `Route introuvable : ${c.req.method} ${c.req.path}`);
