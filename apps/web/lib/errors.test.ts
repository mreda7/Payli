import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';

import fr from '../messages/fr.json';
import { ApiClientError } from './api';
import { describeError } from './errors';

// Même traducteur que `useTranslations('errors')`, typé sur fr.json.
const t = createTranslator({ locale: 'fr', messages: fr, namespace: 'errors' });

describe('describeError', () => {
  it('traduit le code d’erreur de l’API', () => {
    const error = new ApiClientError(503, 'SERVICE_UNAVAILABLE', 'DB down');
    expect(describeError(error, t)).toEqual({
      message: fr.errors.codes.SERVICE_UNAVAILABLE,
      fields: {},
    });
  });

  it('traduit chaque champ invalide à partir de son code Zod', () => {
    const error = new ApiClientError(400, 'VALIDATION_ERROR', 'Invalid request', [
      { path: ['name'], code: 'too_small', message: 'Too small' },
      { path: ['address', 'zipCode'], code: 'invalid_format', message: 'Invalid' },
      { path: ['siret'], code: 'custom', message: 'Bad checksum' },
    ]);
    expect(describeError(error, t)).toEqual({
      message: fr.errors.codes.VALIDATION_ERROR,
      fields: {
        name: fr.errors.validation.too_small,
        'address.zipCode': fr.errors.validation.invalid_format,
        siret: fr.errors.validation.fallback,
      },
    });
  });

  it('garde la première erreur d’un champ qui en a plusieurs', () => {
    const error = new ApiClientError(400, 'VALIDATION_ERROR', 'Invalid request', [
      { path: ['name'], code: 'invalid_type', message: '' },
      { path: ['name'], code: 'too_small', message: '' },
    ]);
    expect(describeError(error, t).fields).toEqual({ name: fr.errors.validation.invalid_type });
  });

  it('ignore des détails hors contrat', () => {
    const error = new ApiClientError(400, 'VALIDATION_ERROR', 'Invalid request', 'oops');
    expect(describeError(error, t).fields).toEqual({});
  });

  it('renvoie un message générique pour une erreur non API (réseau…)', () => {
    expect(describeError(new TypeError('fetch failed'), t)).toEqual({
      message: fr.errors.unknown,
      fields: {},
    });
  });
});
