import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { Toaster, toast } from 'sonner';
import { ApiError, errorMessage } from '@/lib/api';
import { AuthProvider } from '@/lib/auth';
import { initMonitoring, monitoringRootOptions } from '@/lib/monitoring';
import { router } from '@/routes/router';
import './styles.css';

// Error monitoring first, so errors during start-up are reported too (no-op without VITE_SENTRY_DSN).
const monitoring = initMonitoring();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Never retry authorization or validation failures; retry transient errors once.
      retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 1,
      refetchOnWindowFocus: false,
    },
  },
  mutationCache: new MutationCache({
    // Mutations without their own onError still tell the user what went wrong.
    onError: (err, _vars, _ctx, mutation) => {
      if (!mutation.options.onError) toast.error(errorMessage(err));
    },
  }),
});

createRoot(document.getElementById('root')!, monitoringRootOptions(monitoring)).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
        <Toaster richColors closeButton position="top-right" />
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
