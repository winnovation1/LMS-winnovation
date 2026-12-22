import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

const CHUNK_RELOAD_KEY = 'forge_chunk_reload_at';
const CHUNK_RELOAD_COOLDOWN_MS = 10_000;

function isChunkLoadError(error: Error | null): boolean {
  if (!error) return false;
  const msg = error.message ?? '';
  return (
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('error loading dynamically imported module') ||
    error.name === 'ChunkLoadError'
  );
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    if (isChunkLoadError(error)) {
      try {
        const lastReload = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) ?? '0');
        if (Date.now() - lastReload > CHUNK_RELOAD_COOLDOWN_MS) {
          sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
          window.location.reload();
          return;
        }
      } catch {
        // Ignore sessionStorage access errors in restricted browsing modes.
      }
    }
    console.error('Uncaught error in component:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }
      if (isChunkLoadError(this.state.error)) {
        return (
          <div className="rounded-2xl border border-blue-200 bg-blue-50/90 p-6 text-blue-900 shadow-sm">
            <h2 className="mb-1 text-base font-bold">New Update Available</h2>
            <p className="mb-4 text-sm text-blue-700">
              A newer version of Forge LMS was just deployed. Reloading to load the latest files…
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors"
            >
              Reload Page
            </button>
          </div>
        );
      }
      return (
        <div className="rounded-2xl border border-rose-200 bg-rose-50/90 p-6 text-rose-800 shadow-sm">
          <h2 className="mb-2 text-base font-bold text-rose-900">Page Render Error</h2>
          <p className="text-sm font-medium text-rose-700 mb-3">{this.state.error?.message}</p>
          <pre className="max-h-60 overflow-auto rounded-lg bg-white/80 p-3 text-xs font-mono text-rose-600 border border-rose-200">
            {this.state.error?.stack}
          </pre>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 transition-colors"
          >
            Reload Page
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
