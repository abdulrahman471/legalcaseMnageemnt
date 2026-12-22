import { useMutation } from '@tanstack/react-query';
import { MailCheck } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { api, errorMessage } from '@/lib/api';
import type { CurrentUser } from '@/lib/auth';
import { formatDateTime } from '@/lib/utils';

/** True once an unverified account is past its grace period (the API then refuses firm data). */
export function verificationOverdue(user: CurrentUser | null, now = Date.now()): boolean {
  return !!user && !user.emailVerified && !!user.emailVerificationDeadline && new Date(user.emailVerificationDeadline).getTime() <= now;
}

function useResend() {
  return useMutation({
    mutationFn: () => api.post<{ sent: boolean; alreadyVerified: boolean }>('/auth/resend-verification', {}),
    onSuccess: (r) => (r.alreadyVerified ? toast.success('Your email is already verified.') : toast.success('A new verification link is on its way.')),
    onError: (err) => toast.error(errorMessage(err)),
  });
}

export function VerifyEmailBanner({ user }: { user: CurrentUser }) {
  const resend = useResend();
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b bg-accent px-4 py-2 text-center text-xs text-accent-foreground sm:px-6 print:hidden">
      <span>
        Please verify your email address: we sent a link to <strong>{user.email}</strong>
        {user.emailVerificationDeadline ? <> Verify by {formatDateTime(user.emailVerificationDeadline)} to keep access.</> : '.'}
      </span>
      <Button size="sm" variant="link" className="h-auto p-0 text-xs" loading={resend.isPending} onClick={() => resend.mutate()}>
        Resend link
      </Button>
    </div>
  );
}

/** Shown instead of the page once the grace period has passed. */
export function VerifyEmailGate({ user, onRecheck }: { user: CurrentUser; onRecheck: () => Promise<void> }) {
  const resend = useResend();
  const [checking, setChecking] = useState(false);
  return (
    <div role="alert" className="mx-auto flex max-w-md flex-col items-center gap-3 px-6 py-16 text-center">
      <div className="rounded-full bg-primary/10 p-3 text-primary">
        <MailCheck className="size-6" />
      </div>
      <h1 className="text-lg font-semibold">Verify your email to continue</h1>
      <p className="text-sm text-muted-foreground">
        For the security of your firm's matters, LEXFLOW needs to confirm that <strong>{user.email}</strong> is yours. Open the link we sent,
        then come back here.
      </p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <Button loading={resend.isPending} onClick={() => resend.mutate()}>
          Send a new link
        </Button>
        <Button
          variant="outline"
          loading={checking}
          onClick={async () => {
            setChecking(true);
            try {
              await onRecheck();
            } finally {
              setChecking(false);
            }
          }}
        >
          I have verified
        </Button>
      </div>
    </div>
  );
}
