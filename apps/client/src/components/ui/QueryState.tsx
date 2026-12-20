import type { ReactNode } from 'react';
import { Spinner } from './Spinner';
import { errorText } from '../../features/batches/errorText';

/**
 * Independent loading / error state for one dashboard section, so a failing
 * API shows a message and a retry instead of silently rendering zeros.
 */
export function QueryState({
  isLoading,
  error,
  onRetry,
  children,
  minHeight = 'min-h-[96px]',
}: {
  isLoading: boolean;
  error: unknown;
  onRetry?: () => void;
  children: ReactNode;
  minHeight?: string;
}) {
  if (isLoading) {
    return (
      <div className={`flex items-center justify-center ${minHeight}`}>
        <Spinner />
      </div>
    );
  }
  if (error) {
    return (
      <div className={`flex flex-col items-center justify-center gap-2 text-center text-sm text-red-700 ${minHeight}`}>
        <p>{errorText(error, "Couldn't load this section.")}</p>
        {onRetry && (
          <button type="button" onClick={onRetry} className="text-xs font-medium text-red-700 underline">
            Try again
          </button>
        )}
      </div>
    );
  }
  return <>{children}</>;
}
