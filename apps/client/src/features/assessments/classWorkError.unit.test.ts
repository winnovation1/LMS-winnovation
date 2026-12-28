import { describe, expect, it } from 'vitest';
import { ApiClientError } from '../../lib/apiClient';
import { classWorkPublishErrorText } from './ClassWorkModal';

describe('class assignment publish errors', () => {
  it('shows the server message for upload and server failures', () => {
    expect(
      classWorkPublishErrorText(
        new ApiClientError(503, 'File uploads are not configured on this server.')
      )
    ).toBe('File uploads are not configured on this server.');
  });

  it('preserves validation messages and local errors', () => {
    expect(classWorkPublishErrorText(new ApiClientError(400, 'The due date is invalid.'))).toBe(
      'The due date is invalid.'
    );
    expect(classWorkPublishErrorText(new Error('Could not read the file'))).toBe(
      'Could not read the file'
    );
  });
});
