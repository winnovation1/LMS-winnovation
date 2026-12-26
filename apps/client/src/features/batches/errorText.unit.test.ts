import { describe, expect, it } from 'vitest';
import { ApiClientError } from '../../lib/apiClient';
import { errorText } from './errorText';

describe('assignment submission errors', () => {
  it('shows actionable service-unavailable messages from the upload API', () => {
    expect(
      errorText(
        new ApiClientError(503, 'File uploads are not configured on this server. Paste a link instead.'),
        "Your submission couldn't be saved."
      )
    ).toBe('File uploads are not configured on this server. Paste a link instead.');
  });

  it('keeps generic internal server failures on the safe fallback', () => {
    expect(
      errorText(new ApiClientError(500, 'Internal server error'), "Your submission couldn't be saved.")
    ).toBe("Your submission couldn't be saved.");
  });
});
