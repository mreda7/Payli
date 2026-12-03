/**
 * Client API typé : client RPC Hono (`hc`) sur le type de l'app `@payli/api`.
 * Les routes, paramètres et réponses sont inférés depuis le code de l'API.
 * Les erreurs suivent le contrat `ApiErrorBody` de `@payli/contracts`.
 */
import type { AppType } from '@payli/api';
import { ApiErrorBodySchema, type ApiErrorCode } from '@payli/contracts';
import { hc, type ClientRequestOptions, type ClientResponse } from 'hono/client';

/** URL de l'API côté serveur Next (Server Components, Server Actions). */
export const API_URL = process.env['API_URL'] ?? 'http://localhost:3001';

export function createApiClient(baseUrl: string = API_URL, options?: ClientRequestOptions) {
  return hc<AppType>(baseUrl, options);
}

export type ApiClient = ReturnType<typeof createApiClient>;

/** Erreur renvoyée par l'API, ou réponse illisible (proxy, panne réseau…). */
export class ApiClientError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly details: unknown;

  constructor(status: number, code: ApiErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** Renvoie le corps JSON d'une réponse 2xx, ou lève `ApiClientError`. */
export async function unwrap<T>(res: ClientResponse<T, number, 'json'>): Promise<T> {
  if (res.ok) {
    return res.json();
  }
  const parsed = ApiErrorBodySchema.safeParse(await res.json().catch(() => null));
  if (parsed.success) {
    const { code, message, details } = parsed.data.error;
    throw new ApiClientError(res.status, code, message, details);
  }
  throw new ApiClientError(
    res.status,
    'INTERNAL_ERROR',
    `Réponse inattendue de l'API (HTTP ${String(res.status)})`,
  );
}
