import { ApiClientError } from '../../lib/apiClient';
import { apiErrorMessage } from '../../lib/apiErrorMessage';

/** Server message for API errors, the error's own text for local ones. */
export function errorText(error: unknown, fallback: string): string {
  if (error instanceof ApiClientError) return apiErrorMessage(error, fallback);
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}
