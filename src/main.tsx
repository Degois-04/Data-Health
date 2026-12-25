import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined') {
  const isThirdPartyExtensionError = (msg: string, source = '', stack = '') => {
    const combined = `${msg} ${source} ${stack}`;
    return (
      /(?:chrome|moz|safari)-extension:\/\//i.test(combined) ||
      /Failed to connect to MetaMask/i.test(combined)
    );
  };
  window.addEventListener(
    'unhandledrejection',
    (event) => {
      const reason = event.reason as { message?: string; stack?: string } | string | undefined;
      const msg = typeof reason === 'string' ? reason : reason?.message ?? '';
      const stack = typeof reason === 'object' && reason?.stack ? reason.stack : '';
      if (isThirdPartyExtensionError(msg, '', stack)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    true,
  );
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 6000),
      refetchOnWindowFocus: false,
    },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
