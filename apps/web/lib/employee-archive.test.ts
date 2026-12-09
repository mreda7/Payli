import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';

import fr from '../messages/fr.json';
import { ApiClientError } from './api';
import { describeArchiveError } from './employee-archive';

// Same translator as `useTranslations('errors')`, typed on fr.json.
const t = createTranslator({ locale: 'fr', messages: fr, namespace: 'errors' });

describe('describeArchiveError', () => {
  it('translates EMPLOYEE_ARCHIVED from its code and marks the file as already archived', () => {
    const error = new ApiClientError(409, 'EMPLOYEE_ARCHIVED', 'Employee is archived');
    expect(describeArchiveError(error, t)).toEqual({
      message: fr.errors.codes.EMPLOYEE_ARCHIVED,
      alreadyArchived: true,
    });
  });

  it('translates another API error from its code, the file unchanged', () => {
    const error = new ApiClientError(404, 'NOT_FOUND', 'Employee not found');
    expect(describeArchiveError(error, t)).toEqual({
      message: fr.errors.codes.NOT_FOUND,
      alreadyArchived: false,
    });
  });

  it('gives the generic message for an error that is not from the API', () => {
    expect(describeArchiveError(new TypeError('fetch failed'), t)).toEqual({
      message: fr.errors.unknown,
      alreadyArchived: false,
    });
  });
});
