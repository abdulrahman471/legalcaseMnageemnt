import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { INDIAN_STATES, type PermissionKey } from '@lexflow/shared';
import {
  Building2,
  Download,
  IndianRupee,
  KeyRound,
  Laptop,
  Lock,
  MailPlus,
  MoreHorizontal,
  Plus,
  ShieldCheck,
  Trash2,
  UserCog,
  UserRound,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import {
  ConfirmDialog,
  Detail,
  EmptyState,
  ErrorState,
  FormAlert,
  LoadingRows,
  PageHeader,
  Pagination,
  SearchInput,
} from '@/components/common';
import { Button } from '@/components/ui/button';
import { AiSettingsCard } from '@/features/ai/AiSettingsCard';
import { BillingSettingsTab } from '@/features/billing/BillingSettingsTab';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form-controls';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/overlays';
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from '@/components/ui/surfaces';
import { api, downloadFile, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { applyServerErrors } from '@/lib/forms';
import { cn, formatDate, formatDateTime, relativeTime } from '@/lib/utils';
import { strongPassword } from '@/features/auth/AuthPages';
import {
  useMembers,
  useOrganization,
  usePermissionCatalog,
  useAssignableRoles,
  useRoles,
  useSessions,
  type Member,
  type Role,
} from './api';

type TabKey = 'profile' | 'security' | 'organization' | 'billing' | 'members' | 'roles' | 'access';
const TABS: { key: TabKey; label: string; icon: ReactNode; permission?: PermissionKey }[] = [
  { key: 'profile', label: 'My profile', icon: <UserRound /> },
  { key: 'security', label: 'Password & devices', icon: <KeyRound /> },
  { key: 'access', label: 'My access', icon: <ShieldCheck /> },
  { key: 'organization', label: 'Firm', icon: <Building2 />, permission: 'org:read' },
  { key: 'billing', label: 'Billing & GST', icon: <IndianRupee />, permission: 'billing:read' },
  { key: 'members', label: 'Members', icon: <Users />, permission: 'users:read' },
  { key: 'roles', label: 'Roles & permissions', icon: <UserCog />, permission: 'roles:read' },
];

export function SettingsPage() {
  const { tab } = useParams();
  const { can } = useAuth();
  const navigate = useNavigate();
  const visible = TABS.filter((t) => !t.permission || can(t.permission));
  const current = (tab ?? 'profile') as TabKey;
  if (!visible.some((t) => t.key === current)) return <Navigate to="/settings" replace />;

  return (
    <>
      <PageHeader
        title="Settings"
        description="Your account, your firm's members and what each role is allowed to do."
      />
      <div className="grid gap-6 lg:grid-cols-[13rem_1fr]">
        <nav aria-label="Settings sections">
          <Select
            aria-label="Settings section"
            className="lg:hidden"
            value={current}
            onChange={(e) =>
              navigate(e.target.value === 'profile' ? '/settings' : `/settings/${e.target.value}`)
            }
          >
            {visible.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </Select>
          <ul className="hidden flex-col gap-0.5 lg:flex">
            {visible.map((t) => (
              <li key={t.key}>
                <button
                  type="button"
                  aria-current={current === t.key ? 'page' : undefined}
                  onClick={() => navigate(t.key === 'profile' ? '/settings' : `/settings/${t.key}`)}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-muted [&_svg]:size-4',
                    current === t.key && 'bg-muted font-medium',
                  )}
                >
                  {t.icon}
                  {t.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0">
          {current === 'profile' ? <ProfileTab /> : null}
          {current === 'security' ? <SecurityTab /> : null}
          {current === 'access' ? <AccessTab /> : null}
          {current === 'organization' ? <OrganizationTab /> : null}
          {current === 'billing' ? <BillingSettingsTab /> : null}
          {current === 'members' ? <MembersTab /> : null}
          {current === 'roles' ? <RolesTab /> : null}
        </div>
      </div>
    </>
  );
}

// ============================================================================ Profile

const profileSchema = z.object({
  fullName: z.string().trim().min(2, 'At least 2 characters').max(120),
  phone: z.string().trim().max(20),
});
type ProfileForm = z.infer<typeof profileSchema>;

function ProfileTab() {
  const { user, reloadUser } = useAuth();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<ProfileForm>({
    resolver: zodResolver(profileSchema),
    defaultValues: { fullName: user?.fullName ?? '', phone: user?.phone ?? '' },
  });
  const save = useMutation({
    mutationFn: (v: ProfileForm) => api.patch('/auth/me', { fullName: v.fullName, phone: v.phone || null }),
    onSuccess: async (_d, v) => {
      await reloadUser();
      form.reset(v);
      toast.success('Profile saved');
    },
    onError: (err) => setFormError(applyServerErrors(err, form.setError, ['fullName', 'phone'])),
  });
  if (!user) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>My profile</CardTitle>
        <CardDescription>Your name appears on notes, tasks, documents and the audit log.</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          noValidate
          className="grid max-w-xl gap-4"
          onSubmit={form.handleSubmit((v) => (setFormError(null), save.mutate(v)))}
        >
          <FormAlert message={formError} />
          <Field label="Full name" htmlFor="me-name" error={form.formState.errors.fullName?.message}>
            <Input id="me-name" autoComplete="name" {...form.register('fullName')} />
          </Field>
          <Field
            label="Email"
            htmlFor="me-email"
            hint={user.emailVerified ? 'Verified' : 'Not yet verified — check your inbox for the link.'}
          >
            <Input id="me-email" value={user.email} readOnly disabled />
          </Field>
          <Field
            label="Mobile"
            htmlFor="me-phone"
            error={form.formState.errors.phone?.message}
            hint="Indian mobile, e.g. +91 98xxxxxxxx"
          >
            <Input id="me-phone" type="tel" autoComplete="tel" {...form.register('phone')} />
          </Field>
          <div>
            <Button type="submit" loading={save.isPending} disabled={!form.formState.isDirty}>
              Save profile
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

// ============================================================================ Security

const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password'),
    newPassword: strongPassword,
    confirm: z.string(),
  })
  .refine((v) => v.newPassword === v.confirm, { path: ['confirm'], message: 'Passwords do not match' });
type PasswordForm = z.infer<typeof passwordSchema>;

function SecurityTab() {
  const qc = useQueryClient();
  const sessions = useSessions();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<PasswordForm>({
    resolver: zodResolver(passwordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirm: '' },
  });
  const change = useMutation({
    mutationFn: (v: PasswordForm) =>
      api.post('/auth/change-password', { currentPassword: v.currentPassword, newPassword: v.newPassword }),
    onSuccess: () => {
      form.reset();
      void qc.invalidateQueries({ queryKey: ['sessions'] });
      toast.success('Password changed. Other devices have been signed out.');
    },
    onError: (err) => setFormError(applyServerErrors(err, form.setError, ['currentPassword', 'newPassword'])),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => api.delete(`/auth/sessions/${id}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['sessions'] });
      toast.success('Device signed out');
    },
  });

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Change password</CardTitle>
          <CardDescription>Changing your password signs out every other device.</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            noValidate
            className="grid max-w-xl gap-4"
            onSubmit={form.handleSubmit((v) => (setFormError(null), change.mutate(v)))}
          >
            <FormAlert message={formError} />
            <Field
              label="Current password"
              htmlFor="pw-current"
              error={form.formState.errors.currentPassword?.message}
            >
              <Input
                id="pw-current"
                type="password"
                autoComplete="current-password"
                {...form.register('currentPassword')}
              />
            </Field>
            <Field
              label="New password"
              htmlFor="pw-new"
              error={form.formState.errors.newPassword?.message}
              hint="At least 12 characters with upper and lower case, a number and a symbol."
            >
              <Input
                id="pw-new"
                type="password"
                autoComplete="new-password"
                {...form.register('newPassword')}
              />
            </Field>
            <Field
              label="Confirm new password"
              htmlFor="pw-confirm"
              error={form.formState.errors.confirm?.message}
            >
              <Input
                id="pw-confirm"
                type="password"
                autoComplete="new-password"
                {...form.register('confirm')}
              />
            </Field>
            <div>
              <Button type="submit" loading={change.isPending}>
                Change password
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Signed-in devices</CardTitle>
          <CardDescription>
            Sign out any device you do not recognise. Its access ends when its current 15-minute token
            expires.
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          {sessions.isPending ? (
            <LoadingRows rows={3} />
          ) : sessions.isError ? (
            <ErrorState error={sessions.error} onRetry={() => void sessions.refetch()} />
          ) : (
            <ul className="divide-y border-t">
              {sessions.data.map((s) => (
                <li key={s.id} className="flex items-center gap-3 px-5 py-3">
                  <Laptop className="size-5 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {describeAgent(s.userAgent)}
                      {s.current ? (
                        <Badge tone="success" className="ml-2">
                          This device
                        </Badge>
                      ) : null}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {s.ipAddress ?? 'Unknown IP'} · signed in {formatDate(s.createdAt)} · last active{' '}
                      {relativeTime(s.lastUsedAt)}
                    </p>
                  </div>
                  {!s.current ? (
                    <Button
                      size="sm"
                      variant="outline"
                      loading={revoke.isPending && revoke.variables === s.id}
                      onClick={() => revoke.mutate(s.id)}
                    >
                      Sign out
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function describeAgent(ua: string | null): string {
  if (!ua) return 'Unknown device';
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Chrome\//.test(ua)
      ? 'Chrome'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Safari\//.test(ua)
          ? 'Safari'
          : 'Browser';
  const os = /Windows/.test(ua)
    ? 'Windows'
    : /Android/.test(ua)
      ? 'Android'
      : /iPhone|iPad/.test(ua)
        ? 'iOS'
        : /Mac OS X/.test(ua)
          ? 'macOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : '';
  return os ? `${browser} on ${os}` : browser;
}

// ============================================================================ My access

function AccessTab() {
  const { access, activeMembership } = useAuth();
  const catalog = usePermissionCatalog(true);
  if (!access) return null;
  const granted = new Set<string>(access.permissions);
  const modules = groupByModule(catalog.data ?? []);
  return (
    <Card>
      <CardHeader>
        <CardTitle>My access in {activeMembership?.organizationName ?? 'this firm'}</CardTitle>
        <CardDescription>
          Your role is <strong>{access.roleName}</strong>. These permissions are enforced by the server on
          every request.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {catalog.isError ? (
          <ul className="flex flex-wrap gap-1.5">
            {access.permissions.map((p) => (
              <Badge key={p} tone="primary" className="font-mono">
                {p}
              </Badge>
            ))}
          </ul>
        ) : catalog.isPending ? (
          <LoadingRows rows={4} />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {modules.map(([module, perms]) => (
              <div key={module}>
                <p className="mb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {module}
                </p>
                <ul className="flex flex-col gap-1 text-sm">
                  {perms.map((p) => (
                    <li
                      key={p.key}
                      className={cn(
                        'flex items-start gap-2',
                        !granted.has(p.key) &&
                          'text-muted-foreground line-through decoration-muted-foreground/40',
                      )}
                    >
                      <span
                        aria-hidden
                        className={cn(
                          'mt-1.5 size-1.5 shrink-0 rounded-full',
                          granted.has(p.key) ? 'bg-success' : 'bg-muted-foreground/40',
                        )}
                      />
                      <span>
                        {p.description}
                        <span className="sr-only">
                          {granted.has(p.key) ? ' (allowed)' : ' (not allowed)'}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function groupByModule<T extends { module: string }>(items: T[]): [string, T[]][] {
  const map = new Map<string, T[]>();
  for (const i of items) map.set(i.module, [...(map.get(i.module) ?? []), i]);
  return [...map.entries()];
}

// ============================================================================ Organization

const orgSchema = z.object({
  name: z.string().trim().min(2, 'At least 2 characters').max(160),
  email: z.string().trim().max(254),
  phone: z.string().trim().max(20),
  address: z.string().trim().max(400),
  city: z.string().trim().max(80),
  state: z.string(),
  caseRefPrefix: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{1,10}$/, 'Use 1–10 letters or digits'),
});
type OrgForm = z.input<typeof orgSchema>;
const ORG_FIELDS = Object.keys(orgSchema.shape);

function OrganizationTab() {
  const { can, reloadUser } = useAuth();
  const qc = useQueryClient();
  const q = useOrganization();
  const editable = can('org:manage');
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<OrgForm>({ resolver: zodResolver(orgSchema) });
  useEffect(() => {
    if (q.data)
      form.reset({
        name: q.data.name,
        email: q.data.email ?? '',
        phone: q.data.phone ?? '',
        address: q.data.address ?? '',
        city: q.data.city ?? '',
        state: q.data.state ?? '',
        caseRefPrefix: q.data.caseRefPrefix,
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.data]);
  const save = useMutation({
    mutationFn: (v: OrgForm) =>
      api.patch('/organizations/current', {
        name: v.name.trim(),
        email: v.email.trim() || null,
        phone: v.phone.trim() || null,
        address: v.address.trim() || null,
        city: v.city.trim() || null,
        state: v.state || null,
        caseRefPrefix: v.caseRefPrefix.trim().toUpperCase(),
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['organization'] });
      await reloadUser();
      toast.success('Firm details saved');
    },
    onError: (err) => setFormError(applyServerErrors(err, form.setError, ORG_FIELDS)),
  });
  if (q.isPending) return <LoadingRows rows={6} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const e = form.formState.errors;
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>{q.data.name}</CardTitle>
          <CardDescription>
            {q.data.memberCount} member{q.data.memberCount === 1 ? '' : 's'} · workspace since{' '}
            {formatDate(q.data.createdAt)} · times shown in {q.data.timezone}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            noValidate
            className="grid gap-4 sm:grid-cols-2"
            onSubmit={form.handleSubmit((v) => (setFormError(null), save.mutate(v)))}
          >
            <fieldset disabled={!editable} className="contents">
              <div className="sm:col-span-2">
                <FormAlert message={formError} />
              </div>
              <Field label="Firm name" htmlFor="org-name" error={e.name?.message} className="sm:col-span-2">
                <Input id="org-name" {...form.register('name')} />
              </Field>
              <Field label="Office email" htmlFor="org-email" error={e.email?.message}>
                <Input id="org-email" type="email" {...form.register('email')} />
              </Field>
              <Field label="Office phone" htmlFor="org-phone" error={e.phone?.message}>
                <Input id="org-phone" type="tel" {...form.register('phone')} />
              </Field>
              <Field
                label="Address"
                htmlFor="org-address"
                error={e.address?.message}
                className="sm:col-span-2"
              >
                <Textarea id="org-address" rows={2} {...form.register('address')} />
              </Field>
              <Field label="City" htmlFor="org-city" error={e.city?.message}>
                <Input id="org-city" {...form.register('city')} />
              </Field>
              <Field label="State / UT" htmlFor="org-state" error={e.state?.message}>
                <Select id="org-state" {...form.register('state')}>
                  <option value="">—</option>
                  {INDIAN_STATES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label="Case reference prefix"
                htmlFor="org-prefix"
                error={e.caseRefPrefix?.message}
                hint={`New matters are numbered like ${(form.watch('caseRefPrefix') || q.data.caseRefPrefix).toUpperCase()}/${new Date().getFullYear()}/0001. Existing references do not change.`}
              >
                <Input
                  id="org-prefix"
                  maxLength={10}
                  className="uppercase"
                  {...form.register('caseRefPrefix')}
                />
              </Field>
              <Detail label="Plan">
                <span className="capitalize">{q.data.subscriptionTier.toLowerCase()}</span>
              </Detail>
            </fieldset>
            <div className="sm:col-span-2">
              {editable ? (
                <Button type="submit" loading={save.isPending} disabled={!form.formState.isDirty}>
                  Save firm details
                </Button>
              ) : (
                <p className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                  <Lock className="size-3.5" /> Only members who can manage the firm may edit these details.
                </p>
              )}
            </div>
          </form>
        </CardContent>
      </Card>
      <ExportCard />
      <AiSettingsCard />
    </div>
  );
}

/** BL-R1-10: the owner can take all of the firm's data away at any time (owner-only, audited). */
function ExportCard() {
  const { access } = useAuth();
  const owner = access?.roleKey === 'ORG_OWNER';
  const run = useMutation({
    mutationFn: () => downloadFile('/organizations/current/export', 'lexflow-export.json'),
    onSuccess: () =>
      toast.success('Export downloaded', {
        description: 'It holds confidential client data: store it securely.',
      }),
    onError: (err) => toast.error(errorMessage(err, 'Export failed')),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Export firm data</CardTitle>
        <CardDescription>
          One JSON file with every client, matter, hearing, task, document record and audit entry of this
          firm. Passwords, tokens and encryption data are left out and PANs stay masked. Uploaded files are
          listed with their checksums, not embedded. Each export is recorded in the audit log.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {owner ? (
          <Button variant="outline" loading={run.isPending} onClick={() => run.mutate()}>
            <Download /> Download export
          </Button>
        ) : (
          <p className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Lock className="size-3.5" /> Only the firm owner can export all firm data.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

// ============================================================================ Members

const STATUS_TONE = { ACTIVE: 'success', INVITED: 'warning', SUSPENDED: 'danger' } as const;

function MembersTab() {
  const { can, user } = useAuth();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [inviting, setInviting] = useState(false);
  const [roleFor, setRoleFor] = useState<Member | null>(null);
  const [confirm, setConfirm] = useState<{ kind: 'suspend' | 'reactivate' | 'revoke'; m: Member } | null>(
    null,
  );
  const q = useMembers({ page, limit: 25, search: search || undefined, status: status || undefined });
  const roles = useRoles(can('roles:read'));
  const assignableRoles = useAssignableRoles(can('users:invite'));
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['users'] });
    void qc.invalidateQueries({ queryKey: ['roles'] });
    void qc.invalidateQueries({ queryKey: ['lawyers'] });
  };
  const action = useMutation({
    mutationFn: (v: { kind: 'suspend' | 'reactivate' | 'revoke' | 'resend'; m: Member }) =>
      v.kind === 'resend'
        ? api.post(`/users/${v.m.membershipId}/resend-invite`)
        : v.kind === 'revoke'
          ? api.delete(`/users/${v.m.membershipId}/invite`)
          : api.patch(`/users/${v.m.membershipId}/status`, {
              status: v.kind === 'suspend' ? 'SUSPENDED' : 'ACTIVE',
            }),
    onSuccess: (_d, v) => {
      refresh();
      setConfirm(null);
      toast.success(
        {
          resend: 'Invitation sent again',
          revoke: 'Invitation revoked',
          suspend: 'Member suspended — their access ended immediately',
          reactivate: 'Member reactivated',
        }[v.kind],
      );
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-3">
        <div>
          <CardTitle>Members</CardTitle>
          <CardDescription>
            Invite colleagues, change their role, or suspend access when someone leaves the firm.
          </CardDescription>
        </div>
        {can('users:invite') ? (
          <Button onClick={() => setInviting(true)}>
            <MailPlus /> Invite
          </Button>
        ) : null}
      </CardHeader>
      <div className="flex flex-col gap-3 border-y p-3 sm:flex-row">
        <SearchInput
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder="Name or email"
          className="sm:max-w-xs sm:flex-1"
        />
        <Select
          aria-label="Status"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          className="sm:w-40"
        >
          <option value="">Any status</option>
          <option value="ACTIVE">Active</option>
          <option value="INVITED">Invited</option>
          <option value="SUSPENDED">Suspended</option>
        </Select>
      </div>
      {q.isPending ? (
        <LoadingRows rows={6} />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data.data.length === 0 ? (
        <EmptyState title="No members match" />
      ) : (
        <>
          <Table>
            <THead>
              <TR>
                <TH>Member</TH>
                <TH>Role</TH>
                <TH className="hidden md:table-cell">Status</TH>
                <TH className="hidden lg:table-cell">Last sign-in</TH>
                <TH className="w-12">
                  <span className="sr-only">Actions</span>
                </TH>
              </TR>
            </THead>
            <TBody>
              {q.data.data.map((m) => {
                const self = m.userId === user?.id;
                const manage = can('users:manage') && !self;
                const invite = can('users:invite') && m.status === 'INVITED';
                return (
                  <TR key={m.membershipId}>
                    <TD>
                      <div className="font-medium">
                        {m.fullName}
                        {self ? <span className="ml-1 text-xs text-muted-foreground">(you)</span> : null}
                      </div>
                      <div className="text-xs text-muted-foreground">{m.email}</div>
                    </TD>
                    <TD className="text-sm">{m.role.name}</TD>
                    <TD className="hidden md:table-cell">
                      <Badge tone={STATUS_TONE[m.status]}>
                        {m.status.charAt(0) + m.status.slice(1).toLowerCase()}
                      </Badge>
                      {m.status === 'INVITED' && m.inviteExpiresAt ? (
                        <div className="mt-0.5 text-xs text-muted-foreground">
                          expires {formatDate(m.inviteExpiresAt)}
                        </div>
                      ) : null}
                    </TD>
                    <TD className="hidden lg:table-cell text-sm">
                      {m.lastLoginAt ? formatDateTime(m.lastLoginAt) : '—'}
                    </TD>
                    <TD>
                      {manage || invite ? (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${m.fullName}`}>
                              <MoreHorizontal />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent>
                            {manage && m.status !== 'INVITED' ? (
                              <DropdownMenuItem onSelect={() => setRoleFor(m)}>Change role…</DropdownMenuItem>
                            ) : null}
                            {invite ? (
                              <DropdownMenuItem onSelect={() => action.mutate({ kind: 'resend', m })}>
                                Resend invitation
                              </DropdownMenuItem>
                            ) : null}
                            {invite ? (
                              <DropdownMenuItem
                                className="text-destructive"
                                onSelect={() => setConfirm({ kind: 'revoke', m })}
                              >
                                Revoke invitation
                              </DropdownMenuItem>
                            ) : null}
                            {manage && m.status === 'ACTIVE' ? (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  className="text-destructive"
                                  onSelect={() => setConfirm({ kind: 'suspend', m })}
                                >
                                  Suspend access…
                                </DropdownMenuItem>
                              </>
                            ) : null}
                            {manage && m.status === 'SUSPENDED' ? (
                              <DropdownMenuItem onSelect={() => setConfirm({ kind: 'reactivate', m })}>
                                Reactivate
                              </DropdownMenuItem>
                            ) : null}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ) : null}
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
          <Pagination meta={q.data.meta} onPage={setPage} />
        </>
      )}
      <InviteDialog open={inviting} onOpenChange={setInviting} roles={assignableRoles.data ?? []} onDone={refresh} />
      <RoleDialog
        member={roleFor}
        onOpenChange={(o) => !o && setRoleFor(null)}
        roles={roles.data ?? []}
        onDone={refresh}
      />
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={
          confirm?.kind === 'suspend'
            ? `Suspend ${confirm.m.fullName}?`
            : confirm?.kind === 'revoke'
              ? `Revoke the invitation for ${confirm.m.email}?`
              : `Reactivate ${confirm?.m.fullName ?? ''}?`
        }
        description={
          confirm?.kind === 'suspend'
            ? 'They lose access to this firm on their very next request. Their matters, tasks and hearings stay assigned to them until you reassign them.'
            : confirm?.kind === 'revoke'
              ? 'The invitation link stops working.'
              : 'They regain access with their current role.'
        }
        confirmLabel={
          confirm?.kind === 'suspend' ? 'Suspend' : confirm?.kind === 'revoke' ? 'Revoke' : 'Reactivate'
        }
        destructive={confirm?.kind !== 'reactivate'}
        loading={action.isPending}
        onConfirm={() => confirm && action.mutate(confirm)}
      />
    </Card>
  );
}

/** Remounted on each open so the form always starts fresh. */
function InviteDialog(props: Parameters<typeof InviteDialogInner>[0]) {
  return <InviteDialogInner key={props.open ? 'open' : 'closed'} {...props} />;
}

function InviteDialogInner({
  open,
  onOpenChange,
  roles,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  roles: Role[];
  onDone: () => void;
}) {
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [roleId, setRoleId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const invite = useMutation({
    mutationFn: () =>
      api.post('/users/invite', { email: email.trim(), fullName: fullName.trim() || undefined, roleId }),
    onSuccess: () => {
      onDone();
      toast.success(`Invitation sent to ${email.trim()}`);
      onOpenChange(false);
    },
    onError: (err) => setError(errorMessage(err)),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Invite a colleague"
        description="They receive a link to set a password and join this firm. The link expires."
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Enter a valid email address');
            if (!roleId) return setError('Choose a role');
            invite.mutate();
          }}
        >
          <FormAlert message={error} />
          <Field label="Email" htmlFor="inv-email">
            <Input
              id="inv-email"
              type="email"
              autoComplete="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <Field label="Name (optional)" htmlFor="inv-name">
            <Input
              id="inv-name"
              value={fullName}
              maxLength={120}
              onChange={(e) => setFullName(e.target.value)}
            />
          </Field>
          <Field
            label="Role"
            htmlFor="inv-role"
            hint={roles.find((r) => r.id === roleId)?.description ?? undefined}
          >
            <Select id="inv-role" value={roleId} onChange={(e) => setRoleId(e.target.value)}>
              <option value="">Choose…</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={invite.isPending}>
              Send invitation
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Remounted on each open so the form always starts fresh. */
function RoleDialog(props: Parameters<typeof RoleDialogInner>[0]) {
  return <RoleDialogInner key={props.member?.membershipId ?? 'closed'} {...props} />;
}

function RoleDialogInner({
  member,
  onOpenChange,
  roles,
  onDone,
}: {
  member: Member | null;
  onOpenChange: (o: boolean) => void;
  roles: Role[];
  onDone: () => void;
}) {
  const [roleId, setRoleId] = useState(member?.role.id ?? '');
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => api.patch(`/users/${member!.membershipId}/role`, { roleId }),
    onSuccess: () => {
      onDone();
      toast.success('Role changed. It applies from their next request.');
      onOpenChange(false);
    },
    onError: (err) => setError(errorMessage(err)),
  });
  return (
    <Dialog open={!!member} onOpenChange={onOpenChange}>
      <DialogContent title={`Change role for ${member?.fullName ?? ''}`}>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <FormAlert message={error} />
          <Field
            label="Role"
            htmlFor="role-change"
            hint={roles.find((r) => r.id === roleId)?.description ?? undefined}
          >
            <Select id="role-change" value={roleId} onChange={(e) => setRoleId(e.target.value)}>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending} disabled={roleId === member?.role.id}>
              Change role
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================ Roles

function RolesTab() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const roles = useRoles();
  const catalog = usePermissionCatalog();
  const manage = can('roles:manage');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Role | null>(null);
  const selected = roles.data?.find((r) => r.id === selectedId) ?? roles.data?.[0];
  const [draft, setDraft] = useState<Set<string>>(new Set());
  // Re-seed the editable draft whenever a different role (or its saved permissions) is shown.
  const draftSource = selected ? `${selected.id}|${selected.permissions.join(',')}` : '';
  const [seededFrom, setSeededFrom] = useState('');
  if (draftSource !== seededFrom) {
    setSeededFrom(draftSource);
    setDraft(new Set(selected?.permissions ?? []));
  }
  const dirty = useMemo(
    () =>
      !!selected &&
      (draft.size !== selected.permissions.length || selected.permissions.some((p) => !draft.has(p))),
    [draft, selected],
  );
  const modules = groupByModule(catalog.data ?? []);
  const editable = manage && !!selected && !selected.isSystem;

  const save = useMutation({
    mutationFn: () => api.put(`/roles/${selected!.id}/permissions`, { permissions: [...draft] }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['roles'] });
      toast.success('Permissions saved. Members with this role get them on their next request.');
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const remove = useMutation({
    mutationFn: (r: Role) => api.delete(`/roles/${r.id}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['roles'] });
      setDeleting(null);
      setSelectedId(null);
      toast.success('Role deleted');
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  if (roles.isPending || catalog.isPending) return <LoadingRows rows={8} />;
  if (roles.isError) return <ErrorState error={roles.error} onRetry={() => void roles.refetch()} />;
  if (catalog.isError) return <ErrorState error={catalog.error} onRetry={() => void catalog.refetch()} />;

  return (
    <div className="grid gap-4 xl:grid-cols-[16rem_1fr]">
      <Card className="self-start">
        <CardHeader className="flex-row items-center justify-between gap-2">
          <CardTitle>Roles</CardTitle>
          {manage ? (
            <Button size="sm" variant="outline" onClick={() => setCreating(true)}>
              <Plus /> New
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="px-2">
          <ul className="flex flex-col gap-0.5">
            {roles.data.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  aria-current={selected?.id === r.id ? 'true' : undefined}
                  onClick={() => setSelectedId(r.id)}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-muted',
                    selected?.id === r.id && 'bg-muted font-medium',
                  )}
                >
                  <span className="truncate">{r.name}</span>
                  <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                    {r.isSystem ? <Lock className="size-3" aria-label="Built-in role" /> : null}
                    {r.memberCount}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      {selected ? (
        <Card>
          <CardHeader className="flex-row items-start justify-between gap-3">
            <div>
              <CardTitle>{selected.name}</CardTitle>
              <CardDescription>
                {selected.description ?? (selected.isSystem ? 'Built-in role.' : 'Custom role.')}{' '}
                {selected.memberCount} member{selected.memberCount === 1 ? '' : 's'}.
                {selected.isSystem
                  ? ' Built-in roles cannot be changed; create a custom role to tailor access.'
                  : ''}
              </CardDescription>
            </div>
            {editable ? (
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  disabled={selected.memberCount > 0}
                  title={selected.memberCount > 0 ? 'Move its members to another role first' : undefined}
                  onClick={() => setDeleting(selected)}
                >
                  <Trash2 /> Delete
                </Button>
                <Button loading={save.isPending} disabled={!dirty} onClick={() => save.mutate()}>
                  Save permissions
                </Button>
              </div>
            ) : null}
          </CardHeader>
          <CardContent>
            {selected.memberCount > 0 && editable ? (
              <p className="mb-3 text-xs text-muted-foreground">
                A role with members cannot be deleted — move its members to another role first.
              </p>
            ) : null}
            <div className="grid gap-5 md:grid-cols-2">
              {modules.map(([module, perms]) => (
                <fieldset key={module}>
                  <legend className="mb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    {module}
                  </legend>
                  <div className="flex flex-col gap-1.5">
                    {perms.map((p) => (
                      <label
                        key={p.key}
                        className={cn('flex items-start gap-2 text-sm', !editable && 'cursor-default')}
                      >
                        <Checkbox
                          className="mt-0.5"
                          checked={draft.has(p.key)}
                          disabled={!editable}
                          onChange={(e) =>
                            setDraft((d) => {
                              const n = new Set(d);
                              if (e.target.checked) n.add(p.key);
                              else n.delete(p.key);
                              return n;
                            })
                          }
                        />
                        <span>
                          {p.description}
                          <span className="block font-mono text-[11px] text-muted-foreground">{p.key}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))}
            </div>
          </CardContent>
        </Card>
      ) : null}

      <CreateRoleDialog
        open={creating}
        onOpenChange={setCreating}
        onCreated={(r) => {
          void qc.invalidateQueries({ queryKey: ['roles'] });
          setSelectedId(r.id);
        }}
      />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete the role "${deleting?.name ?? ''}"?`}
        description="This cannot be undone."
        confirmLabel="Delete role"
        destructive
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </div>
  );
}

/** Remounted on each open so the form always starts fresh. */
function CreateRoleDialog(props: Parameters<typeof CreateRoleDialogInner>[0]) {
  return <CreateRoleDialogInner key={props.open ? 'open' : 'closed'} {...props} />;
}

function CreateRoleDialogInner({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onCreated: (r: Role) => void;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: () =>
      api.post<Role>('/roles', {
        name: name.trim(),
        description: description.trim() || null,
        permissions: [],
      }),
    onSuccess: (r) => {
      onCreated(r);
      toast.success('Role created — now choose its permissions');
      onOpenChange(false);
    },
    onError: (err) => setError(errorMessage(err)),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="New custom role"
        description="Starts with no permissions; tick what it needs afterwards."
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim().length < 2) return setError('Give the role a name');
            create.mutate();
          }}
        >
          <FormAlert message={error} />
          <Field label="Name" htmlFor="role-name">
            <Input
              id="role-name"
              value={name}
              maxLength={80}
              placeholder="Billing clerk"
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label="Description (optional)" htmlFor="role-desc">
            <Textarea
              id="role-desc"
              rows={2}
              value={description}
              maxLength={300}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={create.isPending}>
              Create role
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
