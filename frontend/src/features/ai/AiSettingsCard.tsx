import { Lock, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog, ErrorState } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/form-controls';
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Skeleton } from '@/components/ui/surfaces';
import { errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';
import { useAiStatus, useUpdateAiSettings } from './api';

/** Firm-level switch for the matter assistant. Only the firm owner can change it. */
export function AiSettingsCard() {
  const status = useAiStatus();
  const update = useUpdateAiSettings();
  const [confirm, setConfirm] = useState<'enable' | 'names' | null>(null);

  const save = (body: { enabled: boolean; includePartyNames?: boolean }, done: string) =>
    update.mutate(body, {
      onSuccess: () => {
        setConfirm(null);
        toast.success(done);
      },
      onError: (err) => toast.error(errorMessage(err)),
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          <Sparkles className="size-4 text-primary" /> AI matter assistant
          {status.data ? <Badge tone={status.data.firmEnabled ? 'success' : 'neutral'}>{status.data.firmEnabled ? 'On' : 'Off'}</Badge> : null}
        </CardTitle>
        <CardDescription>
          Drafts a case brief or a hearing checklist from a matter’s own records, for an advocate to check. It sends case details, hearings, tasks,
          document titles and, if the user chooses, internal notes to the AI provider. It never sends document contents, client contact details
          or PAN. Drafts are not saved unless a person saves one as a note, and each draft is recorded in the audit log without its text.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        {status.isPending ? (
          <Skeleton className="h-9 w-48" />
        ) : status.isError ? (
          <ErrorState error={status.error} onRetry={() => void status.refetch()} />
        ) : !status.data.serverConfigured ? (
          <p className="inline-flex items-center gap-1 text-sm text-muted-foreground">
            <Lock className="size-3.5" /> No AI provider is set up on this server, so the assistant cannot be switched on.
          </p>
        ) : !status.data.canManage ? (
          <p className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Lock className="size-3.5" /> Only the firm owner can change this setting.
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3">
              {status.data.firmEnabled ? (
                <Button variant="outline" loading={update.isPending} onClick={() => save({ enabled: false }, 'AI assistant switched off')}>
                  Switch off
                </Button>
              ) : (
                <Button onClick={() => setConfirm('enable')}>
                  <Sparkles /> Switch on for the firm
                </Button>
              )}
              {status.data.model ? <span className="text-xs text-muted-foreground">Provider: {status.data.provider} · {status.data.model}</span> : null}
            </div>
            {status.data.firmEnabled ? (
              <label className="flex items-start gap-2 text-sm">
                <Checkbox
                  className="mt-0.5"
                  checked={status.data.includePartyNames}
                  disabled={update.isPending}
                  onChange={(e) =>
                    e.target.checked
                      ? setConfirm('names')
                      : save({ enabled: true, includePartyNames: false }, 'Party names will be replaced with placeholders')
                  }
                />
                <span>
                  Send real party and client names
                  <span className="block text-xs text-muted-foreground">
                    Off by default: names are replaced with placeholders such as [PARTY-1] before anything is sent, and put back in the draft you see.
                  </span>
                </span>
              </label>
            ) : null}
            {status.data.settingsUpdatedAt ? (
              <p className="text-xs text-muted-foreground">Last changed {formatDateTime(status.data.settingsUpdatedAt)}</p>
            ) : null}
          </>
        )}
      </CardContent>

      <ConfirmDialog
        open={confirm === 'enable'}
        onOpenChange={(o) => setConfirm(o ? 'enable' : null)}
        title="Switch on the AI matter assistant?"
        description="Everyone in the firm who can open a matter will be able to request drafts for it. Matter details they can see will be sent to the AI provider. Confirm that this fits your client engagement terms and the provider’s data terms."
        confirmLabel="Switch on"
        loading={update.isPending}
        onConfirm={() => save({ enabled: true }, 'AI assistant switched on')}
      />
      <ConfirmDialog
        open={confirm === 'names'}
        onOpenChange={(o) => setConfirm(o ? 'names' : null)}
        title="Send real party names?"
        description="Party and client names will be sent to the AI provider as written. Drafts can be slightly more natural, but more personal data leaves LEXFLOW."
        confirmLabel="Send names"
        loading={update.isPending}
        onConfirm={() => save({ enabled: true, includePartyNames: true }, 'Party names will be sent')}
      />
    </Card>
  );
}
