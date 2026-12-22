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
  const [confirm, setConfirm] = useState<'enable' | 'names' | 'documents' | null>(null);

  const save = (body: { enabled: boolean; includePartyNames?: boolean; documentTextEnabled?: boolean }, done: string) =>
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
          Drafts a case brief, a hearing checklist, suggested next steps or a plain-language client update from a matter’s own records, for an advocate to check. It sends case details, hearings, tasks,
          document titles and, if the user chooses, internal notes to the AI provider. It never sends client contact details or PAN, and sends
          document text only if you also allow it below (for questions answered from a matter’s documents). Drafts are not saved unless a person
          saves one, and each request is recorded in the audit log without its text.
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
            {status.data.firmEnabled ? (
              <label className="flex items-start gap-2 text-sm">
                <Checkbox
                  className="mt-0.5"
                  checked={status.data.documentTextEnabled}
                  disabled={update.isPending}
                  onChange={(e) =>
                    e.target.checked
                      ? setConfirm('documents')
                      : save({ enabled: true, documentTextEnabled: false }, 'Document text will no longer be sent')
                  }
                />
                <span>
                  Allow questions answered from document text
                  <span className="block text-xs text-muted-foreground">
                    Off by default. When on, Matter intelligence sends the few passages that match a question (at most ten, from documents the person asking can open) and
                    stores the answer as a draft for an advocate to approve.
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
      <ConfirmDialog
        open={confirm === 'documents'}
        onOpenChange={(o) => setConfirm(o ? 'documents' : null)}
        title="Allow document text to be sent?"
        description="Passages from pleadings, orders, evidence and correspondence will be sent to the AI provider when someone asks a question about a matter. LEXFLOW removes PAN, Aadhaar, phone numbers, email addresses and bank details, and hides the matter’s party names unless you chose to send them. Other names in a document (witnesses, counsel, relatives) are sent as written. This is the most sensitive data in LEXFLOW: confirm that your client engagement terms and the provider’s data terms (retention, training, location) allow it."
        confirmLabel="Allow document text"
        loading={update.isPending}
        onConfirm={() => save({ enabled: true, documentTextEnabled: true }, 'Questions can now be answered from document text')}
      />
    </Card>
  );
}
