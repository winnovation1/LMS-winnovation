import { describe, expect, it } from 'vitest';
import { ApiClientError } from './apiClient';
import { apiErrorMessage } from './apiErrorMessage';

describe('apiErrorMessage', () => {
  it('shows safe server-provided 503 messages', () => {
    expect(
      apiErrorMessage(
        new ApiClientError(
          503,
          'The database is not up to date. Ask an admin to run `npm run db:migrate`.'
        ),
        "The batch couldn't be saved."
      )
    ).toBe('The database is not up to date. Ask an admin to run `npm run db:migrate`.');
  });

  it('uses the fallback for generic server errors', () => {
    expect(
      apiErrorMessage(
        new ApiClientError(500, 'Internal server error'),
        "The batch couldn't be saved."
      )
    ).toBe("The batch couldn't be saved.");
  });

  it('preserves actionable validation errors', () => {
    expect(
      apiErrorMessage(new ApiClientError(400, 'Course not found'), 'Request failed')
    ).toBe('Course not found');
  });
});
