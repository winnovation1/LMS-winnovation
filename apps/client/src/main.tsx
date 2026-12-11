import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from './App';
import { ApiClientError } from './lib/apiClient';
import './index.css';

// Client errors (4xx) and "database not up to date" (503) won't fix
// themselves — fail fast instead of retrying 3 times with backoff, which
// made pages spin for ~7 seconds before showing anything.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (failureCount, error) => {
        if (error instanceof ApiClientError && error.status < 500) return false;
        if (error instanceof ApiClientError && error.status === 503) return false;
        return failureCount < 1;
      },
      refetchOnWindowFocus: false,
    },
  },
});

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element not found');
}

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>
);
