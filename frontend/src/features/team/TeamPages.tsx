import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ASSIGNMENT_ROLE_LABELS, HEARING_TYPE_LABELS, LAWYER_AVAILABILITY, LAWYER_AVAILABILITY_LABELS } from '@lexflow/shared';
import { ArrowLeft, ArrowRightLeft, Briefcase, CalendarClock, ListChecks, Mail, Pencil, Phone, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import { Can, Detail, EmptyState, ErrorState, FormAlert, LoadingRows, PageHeader, SearchInput } from '@/components/common';
import { AvailabilityBadge, CaseStatusBadge, EnumOptions, NextHearing, PriorityBadge } from '@/components/domain';
import { EntityPicker, type OptionsHook } from '@/components/EntityPicker';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, Select } from '@/components/ui/form-controls';
import { Dialog, DialogContent, DialogFooter, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/overlays';
import { Avatar, Badge, Card, CardContent, CardHeader, CardTitle, Table, TBody, TD, TH, THead, TR } from '@/components/ui/surfaces';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { applyServerErrors, optionalNumber } from '@/lib/forms';
import { useUrlFilters } from '@/lib/url-state';
import { cn, formatDate, formatDateTime } from '@/lib/utils';
import { WorkloadView } from '@/features/insights/Workload';
import { useMembers } from '@/features/settings/api';
import { useLawyer, useLawyers, useStaff, type Lawyer, type LawyerDetail } from './api';
import { HandoverDialog } from './HandoverDialog';

/** Members who do not yet have the given profile (value = userId). */
const makeMemberWithoutProfile =
  (kind: 'lawyer' | 'staff'): OptionsHook =>
  (search, enabled) => {
    const q = useMembers({ search: search || undefined, status: 'ACTIVE', limit: 50 }, enabled);
    return {
      data: q.data?.data
        .filter((m) => !m.lawyerProfileId && (kind === 'lawyer' || !m.staffProfileId))
        .map((m) => ({ id: m.userId, label: m.fullName, sub: `${m.role.name} · ${m.email}` })),
      isFetching: q.isFetching,
      isError: q.isError,
    };
  };
const useMemberWithoutLawyer = makeMemberWithoutProfile('lawyer');
const useMemberWithoutStaff = makeMemberWithoutProfile('staff');

function Capacity({ l }: { l: Lawyer }) {
  if (!l.maxActiveCases) return <span className="tabular-nums">{l.workload.activeCases}</span>;
  const pct = Math.min(100, Math.round((l.workload.activeCases / l.maxActiveCases) * 100));
  return (
    <div className="flex min-w-24 items-center gap-2" title={`${l.workload.activeCases} of ${l.maxActiveCases} active matters`}>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div className={cn('h-full rounded-full', pct >= 100 ? 'bg-destructive' : pct >= 80 ? 'bg-warning' : 'bg-primary')} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs tabular-nums">
        {l.workload.activeCases}/{l.maxActiveCases}
      </span>
    </div>
  );
}

// ============================================================================ Team list

export function TeamPage() {
  const navigate = useNavigate();
  const { values, set } = useUrlFilters(['tab', 'search', 'availability', 'inactive', 'add'] as const);
  const { can } = useAuth();
  const showWorkload = can('cases:read');
  const tab = values.tab === 'staff' ? 'staff' : values.tab === 'workload' && showWorkload ? 'workload' : 'advocates';
  const lawyers = useLawyers({ search: values.search || undefined, availabilityStatus: values.availability || undefined, includeInactive: values.inactive === '1' || undefined });
  const staff = useStaff(values.inactive === '1');
  const staffRows = (staff.data ?? []).filter((s) => !values.search || `${s.fullName} ${s.designation} ${s.email}`.toLowerCase().includes(values.search.toLowerCase()));

  return (
    <>
      <PageHeader
        title="Team"
        description="Advocates and staff of the firm, with live workload from their assigned matters, hearings and tasks."
        actions={
          <Can permission="lawyers:manage">
            <Button onClick={() => set({ add: tab === 'staff' ? 'staff' : 'lawyer' })}>
              <UserPlus /> {tab === 'staff' ? 'Add staff profile' : 'Add advocate profile'}
            </Button>
          </Can>
        }
      />
      <Tabs value={tab} onValueChange={(v) => set({ tab: v === 'advocates' ? null : v })}>
        <Card>
          <div className="flex flex-col gap-3 border-b p-3 lg:flex-row lg:items-center">
            <TabsList>
              <TabsTrigger value="advocates">Advocates</TabsTrigger>
              <TabsTrigger value="staff">Staff</TabsTrigger>
              {showWorkload ? <TabsTrigger value="workload">Workload</TabsTrigger> : null}
            </TabsList>
            {tab === 'workload' ? null : (
              <>
                <SearchInput value={values.search} onChange={(v) => set({ search: v })} placeholder="Name, email or designation" className="lg:max-w-xs lg:flex-1" />
                {tab === 'advocates' ? (
                  <Select aria-label="Availability" value={values.availability} onChange={(e) => set({ availability: e.target.value })} className="sm:w-40">
                    <EnumOptions labels={LAWYER_AVAILABILITY_LABELS} placeholder="Any availability" />
                  </Select>
                ) : null}
                <label className="flex items-center gap-2 text-sm whitespace-nowrap lg:ml-auto">
                  <Checkbox checked={values.inactive === '1'} onChange={(e) => set({ inactive: e.target.checked ? '1' : null })} />
                  Include former members
                </label>
              </>
            )}
          </div>
          <TabsContent value="advocates" className="pt-0">
            {lawyers.isPending ? (
              <LoadingRows rows={6} />
            ) : lawyers.isError ? (
              <ErrorState error={lawyers.error} onRetry={() => void lawyers.refetch()} />
            ) : lawyers.data.length === 0 ? (
              <EmptyState title="No advocates found" description="Give an active member an advocate profile so matters and hearings can be assigned to them." />
            ) : (
              <Table>
                <THead>
                  <TR>
                    <TH>Advocate</TH>
                    <TH className="hidden md:table-cell">Enrolment</TH>
                    <TH className="hidden lg:table-cell">Practice areas</TH>
                    <TH>Matters</TH>
                    <TH className="hidden sm:table-cell">Hearings / tasks</TH>
                    <TH className="hidden sm:table-cell">Availability</TH>
                  </TR>
                </THead>
                <TBody>
                  {lawyers.data.map((l) => (
                    <TR key={l.id} className={cn('cursor-pointer', !l.isActive && 'opacity-60')} onClick={() => navigate(`/team/${l.id}`)}>
                      <TD>
                        <div className="flex items-center gap-3">
                          <Avatar name={l.fullName} className="size-8" />
                          <div className="min-w-0">
                            <Link to={`/team/${l.id}`} onClick={(e) => e.stopPropagation()} className="font-medium hover:underline">
                              {l.fullName}
                            </Link>
                            <div className="truncate text-xs text-muted-foreground">
                              {l.designation ?? 'Advocate'} · {l.roleName}
                              {!l.isActive ? ' · inactive' : ''}
                            </div>
                          </div>
                        </div>
                      </TD>
                      <TD className="hidden md:table-cell text-sm">
                        {l.barEnrollmentNo ?? '—'}
                        {l.barCouncilState ? <div className="text-xs text-muted-foreground">{l.barCouncilState}</div> : null}
                      </TD>
                      <TD className="hidden lg:table-cell">
                        <div className="flex max-w-xs flex-wrap gap-1">
                          {l.practiceAreas.slice(0, 3).map((p) => (
                            <Badge key={p}>{p}</Badge>
                          ))}
                          {l.practiceAreas.length > 3 ? <span className="text-xs text-muted-foreground">+{l.practiceAreas.length - 3}</span> : null}
                        </div>
                      </TD>
                      <TD>
                        <Capacity l={l} />
                      </TD>
                      <TD className="hidden sm:table-cell text-sm tabular-nums">
                        {l.workload.upcomingHearings} / {l.workload.openTasks}
                      </TD>
                      <TD className="hidden sm:table-cell">
                        <AvailabilityBadge status={l.availabilityStatus} />
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </TabsContent>
          {showWorkload ? (
            <TabsContent value="workload" className="pt-0">
              <WorkloadView />
            </TabsContent>
          ) : null}
          <TabsContent value="staff" className="pt-0">
            {staff.isPending ? (
              <LoadingRows rows={4} />
            ) : staff.isError ? (
              <ErrorState error={staff.error} onRetry={() => void staff.refetch()} />
            ) : staffRows.length === 0 ? (
              <EmptyState title="No staff profiles" description="Clerks, paralegals and accountants appear here once they have a staff profile." />
            ) : (
              <Table>
                <THead>
                  <TR>
                    <TH>Name</TH>
                    <TH>Designation</TH>
                    <TH className="hidden md:table-cell">Department</TH>
                    <TH className="hidden sm:table-cell">Role</TH>
                  </TR>
                </THead>
                <TBody>
                  {staffRows.map((s) => (
                    <TR key={s.id} className={cn(!s.isActive && 'opacity-60')}>
                      <TD>
                        <div className="font-medium">{s.fullName}</div>
                        <div className="text-xs text-muted-foreground">{s.email}</div>
                      </TD>
                      <TD className="text-sm">{s.designation}</TD>
                      <TD className="hidden md:table-cell text-sm">{s.department ?? '—'}</TD>
                      <TD className="hidden sm:table-cell text-sm">
                        {s.roleName}
                        {!s.isActive ? ' · inactive' : ''}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </TabsContent>
        </Card>
      </Tabs>
      <LawyerFormDialog open={values.add === 'lawyer'} onOpenChange={(o) => !o && set({ add: null })} onSaved={(l) => navigate(`/team/${l.id}`)} />
      <StaffDialog open={values.add === 'staff'} onOpenChange={(o) => !o && set({ add: null })} />
    </>
  );
}

// ============================================================================ Advocate form

const lawyerSchema = z.object({
  userId: z.string(),
  designation: z.string().trim().max(120),
  barEnrollmentNo: z.string().trim().max(40),
  barCouncilState: z.string().trim().max(80),
  enrollmentYear: z.string().regex(/^(\d{4})?$/, 'Four-digit year'),
  qualifications: z.string().trim().max(300),
  practiceAreas: z.string().max(1000),
  availabilityStatus: z.enum(LAWYER_AVAILABILITY),
  maxActiveCases: z.string().regex(/^(\d{1,3})?$/, 'A number up to 500'),
});
type LawyerForm = z.infer<typeof lawyerSchema>;
const LAWYER_FIELDS = Object.keys(lawyerSchema.shape);

function useInvalidateTeam() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ['lawyers'] });
    void qc.invalidateQueries({ queryKey: ['users'] });
  };
}

/** Remounted on each open so the form always starts fresh. */
function LawyerFormDialog(props: Parameters<typeof LawyerFormDialogInner>[0]) {
  return <LawyerFormDialogInner key={props.open ? 'open' : 'closed'} {...props} />;
}

function LawyerFormDialogInner({ open, onOpenChange, lawyer, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; lawyer?: LawyerDetail; onSaved?: (l: Lawyer) => void }) {
  const invalidate = useInvalidateTeam();
  const [formError, setFormError] = useState<string | null>(null);
  const [member, setMember] = useState<{ id: string; label: string } | null>(null);
  const defaults = (): LawyerForm => ({
    userId: '',
    designation: lawyer?.designation ?? '',
    barEnrollmentNo: lawyer?.barEnrollmentNo ?? '',
    barCouncilState: lawyer?.barCouncilState ?? '',
    enrollmentYear: lawyer?.enrollmentYear ? String(lawyer.enrollmentYear) : '',
    qualifications: lawyer?.qualifications ?? '',
    practiceAreas: lawyer?.practiceAreas.join(', ') ?? '',
    availabilityStatus: lawyer?.availabilityStatus ?? 'AVAILABLE',
    maxActiveCases: lawyer?.maxActiveCases ? String(lawyer.maxActiveCases) : '',
  });
  const form = useForm<LawyerForm>({ resolver: zodResolver(lawyerSchema), defaultValues: defaults() });
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = form;


  const save = useMutation({
    mutationFn: (v: LawyerForm) => {
      const body = {
        designation: v.designation || null,
        barEnrollmentNo: v.barEnrollmentNo || null,
        barCouncilState: v.barCouncilState || null,
        enrollmentYear: optionalNumber(v.enrollmentYear) ?? null,
        qualifications: v.qualifications || null,
        practiceAreas: v.practiceAreas
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        availabilityStatus: v.availabilityStatus,
        maxActiveCases: optionalNumber(v.maxActiveCases) ?? null,
      };
      return lawyer ? api.patch<Lawyer>(`/lawyers/${lawyer.id}`, body) : api.post<Lawyer>('/lawyers', { ...body, userId: member!.id });
    },
    onSuccess: (l) => {
      invalidate();
      toast.success(lawyer ? 'Profile updated' : 'Advocate profile created');
      onOpenChange(false);
      onSaved?.(l);
    },
    onError: (err) => setFormError(applyServerErrors(err, setError, LAWYER_FIELDS)),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={lawyer ? `Edit ${lawyer.fullName}` : 'Add an advocate profile'} description={lawyer ? undefined : 'Matters and hearings can be assigned to members with an advocate profile.'} wide>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={handleSubmit((v) => {
            if (!lawyer && !member) return setFormError('Choose the member');
            save.mutate(v);
          })}
        >
          <FormAlert message={formError} />
          <div className="grid gap-4 sm:grid-cols-2">
            {!lawyer ? (
              <Field label="Member" htmlFor="lawyer-member" className="sm:col-span-2" hint="Only active members without an advocate profile are listed.">
                <EntityPicker id="lawyer-member" useOptions={useMemberWithoutLawyer} value={member?.id ?? ''} selectedLabel={member?.label} onChange={(o) => setMember(o ? { id: o.id, label: o.label } : null)} placeholder="Search members" />
              </Field>
            ) : null}
            <Field label="Designation" htmlFor="lawyer-designation" error={errors.designation?.message}>
              <Input id="lawyer-designation" placeholder="Senior Associate" {...register('designation')} />
            </Field>
            <Field label="Availability" htmlFor="lawyer-availability" error={errors.availabilityStatus?.message}>
              <Select id="lawyer-availability" {...register('availabilityStatus')}>
                <EnumOptions labels={LAWYER_AVAILABILITY_LABELS} />
              </Select>
            </Field>
            <Field label="Bar enrolment no." htmlFor="lawyer-bar" error={errors.barEnrollmentNo?.message} hint="As issued by the State Bar Council, e.g. D/1234/2015">
              <Input id="lawyer-bar" autoCapitalize="characters" {...register('barEnrollmentNo')} />
            </Field>
            <Field label="State Bar Council" htmlFor="lawyer-council" error={errors.barCouncilState?.message}>
              <Input id="lawyer-council" placeholder="Delhi" {...register('barCouncilState')} />
            </Field>
            <Field label="Year of enrolment" htmlFor="lawyer-year" error={errors.enrollmentYear?.message}>
              <Input id="lawyer-year" inputMode="numeric" maxLength={4} {...register('enrollmentYear')} />
            </Field>
            <Field label="Matter capacity" htmlFor="lawyer-max" error={errors.maxActiveCases?.message} hint="Optional. Used to flag over-allocation.">
              <Input id="lawyer-max" inputMode="numeric" {...register('maxActiveCases')} />
            </Field>
            <Field label="Practice areas" htmlFor="lawyer-areas" error={errors.practiceAreas?.message} className="sm:col-span-2" hint="Comma-separated, e.g. Civil, Arbitration, Consumer">
              <Input id="lawyer-areas" {...register('practiceAreas')} />
            </Field>
            <Field label="Qualifications" htmlFor="lawyer-quals" error={errors.qualifications?.message} className="sm:col-span-2">
              <Input id="lawyer-quals" placeholder="B.A. LL.B. (Hons.)" {...register('qualifications')} />
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending}>
              {lawyer ? 'Save' : 'Create profile'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Remounted on each open so the form always starts fresh. */
function StaffDialog(props: Parameters<typeof StaffDialogInner>[0]) {
  return <StaffDialogInner key={props.open ? 'open' : 'closed'} {...props} />;
}

function StaffDialogInner({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const invalidate = useInvalidateTeam();
  const [member, setMember] = useState<{ id: string; label: string } | null>(null);
  const [designation, setDesignation] = useState('');
  const [department, setDepartment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => api.post('/lawyers/staff', { userId: member!.id, designation: designation.trim(), department: department.trim() || null }),
    onSuccess: () => {
      invalidate();
      toast.success('Staff profile created');
      onOpenChange(false);
    },
    onError: (err) => setError(applyServerErrors(err, () => undefined)),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Add a staff profile" description="For clerks, paralegals, accountants and other non-advocate staff.">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!member) return setError('Choose the member');
            if (designation.trim().length < 2) return setError('Give a designation, e.g. Court clerk');
            save.mutate();
          }}
        >
          <FormAlert message={error} />
          <Field label="Member" htmlFor="staff-member">
            <EntityPicker id="staff-member" useOptions={useMemberWithoutStaff} value={member?.id ?? ''} selectedLabel={member?.label} onChange={(o) => setMember(o ? { id: o.id, label: o.label } : null)} placeholder="Search members" />
          </Field>
          <Field label="Designation" htmlFor="staff-designation">
            <Input id="staff-designation" value={designation} maxLength={120} placeholder="Court clerk" onChange={(e) => setDesignation(e.target.value)} />
          </Field>
          <Field label="Department" htmlFor="staff-department">
            <Input id="staff-department" value={department} maxLength={120} placeholder="Litigation support" onChange={(e) => setDepartment(e.target.value)} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending}>
              Create profile
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================ Advocate detail

export function LawyerDetailPage() {
  const { id } = useParams();
  const q = useLawyer(id);
  if (q.isPending) return <LoadingRows rows={10} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  return <LawyerView l={q.data} />;
}

function LawyerView({ l }: { l: LawyerDetail }) {
  const { can } = useAuth();
  const [editing, setEditing] = useState(false);
  const [handingOver, setHandingOver] = useState(false);
  return (
    <>
      <div className="mb-2">
        <Link to="/team" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" /> Team
        </Link>
      </div>
      <PageHeader
        title={l.fullName}
        description={`${l.designation ?? 'Advocate'} · ${l.roleName}${l.isActive ? '' : ' · inactive'}`}
        actions={
          <Can permission="lawyers:manage">
            <Button variant="outline" onClick={() => setHandingOver(true)}>
              <ArrowRightLeft /> Hand over work
            </Button>
            <Button variant="outline" onClick={() => setEditing(true)}>
              <Pencil /> Edit profile
            </Button>
          </Can>
        }
      >
        <div className="mt-2">
          <AvailabilityBadge status={l.availabilityStatus} />
        </div>
      </PageHeader>

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {[
          { icon: <Briefcase />, label: 'Active matters', value: l.maxActiveCases ? `${l.workload.activeCases} / ${l.maxActiveCases}` : l.workload.activeCases },
          { icon: <CalendarClock />, label: 'Upcoming hearings', value: l.workload.upcomingHearings },
          { icon: <ListChecks />, label: 'Open tasks', value: l.workload.openTasks },
        ].map((k) => (
          <Card key={k.label}>
            <CardContent className="flex items-center gap-3 py-4 [&_svg]:size-5 [&_svg]:text-muted-foreground">
              {k.icon}
              <div>
                <p className="text-xs text-muted-foreground">{k.label}</p>
                <p className="font-serif text-2xl font-semibold tabular-nums">{k.value}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Profile</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            <Detail label="Email">
              <a href={`mailto:${l.email}`} className="inline-flex items-center gap-1 hover:underline">
                <Mail className="size-4 text-muted-foreground" /> {l.email}
              </a>
            </Detail>
            {l.phone ? (
              <Detail label="Phone">
                <a href={`tel:${l.phone}`} className="inline-flex items-center gap-1 hover:underline">
                  <Phone className="size-4 text-muted-foreground" /> {l.phone}
                </a>
              </Detail>
            ) : null}
            <Detail label="Bar enrolment">{[l.barEnrollmentNo, l.barCouncilState, l.enrollmentYear].filter(Boolean).join(' · ') || '—'}</Detail>
            <Detail label="Qualifications">{l.qualifications ?? '—'}</Detail>
            <Detail label="Practice areas">
              {l.practiceAreas.length ? (
                <span className="flex flex-wrap gap-1">
                  {l.practiceAreas.map((p) => (
                    <Badge key={p}>{p}</Badge>
                  ))}
                </span>
              ) : (
                '—'
              )}
            </Detail>
            <Detail label="Profile since">{formatDate(l.createdAt)}</Detail>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Assigned matters</CardTitle>
          </CardHeader>
          <CardContent className="px-0">
            {l.assignments.length === 0 ? (
              <p className="px-5 text-sm text-muted-foreground">No matters assigned.</p>
            ) : (
              <Table>
                <THead>
                  <TR>
                    <TH>Matter</TH>
                    <TH className="hidden sm:table-cell">Role</TH>
                    <TH className="hidden md:table-cell">Next hearing</TH>
                    <TH>Status</TH>
                  </TR>
                </THead>
                <TBody>
                  {l.assignments.map((a) => (
                    <TR key={a.id}>
                      <TD className="max-w-[16rem]">
                        <Link to={`/cases/${a.case.id}`} className="font-medium hover:underline">
                          {a.case.caseRef}
                        </Link>
                        <div className="truncate text-sm">{a.case.title}</div>
                      </TD>
                      <TD className="hidden sm:table-cell text-sm">{ASSIGNMENT_ROLE_LABELS[a.assignmentRole]}</TD>
                      <TD className="hidden md:table-cell">
                        <NextHearing date={a.case.nextHearingDate} />
                      </TD>
                      <TD>
                        <div className="flex flex-col items-start gap-1">
                          <CaseStatusBadge status={a.case.status} />
                          {a.case.priority === 'HIGH' || a.case.priority === 'URGENT' ? <PriorityBadge priority={a.case.priority} /> : null}
                        </div>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Upcoming hearings</CardTitle>
          </CardHeader>
          <CardContent className="px-0">
            {l.upcomingHearings.length === 0 ? (
              <p className="px-5 text-sm text-muted-foreground">Nothing in the diary.</p>
            ) : (
              <ul className="divide-y border-t">
                {l.upcomingHearings.map((h) => (
                  <li key={h.id}>
                    <Link to={`/hearings/${h.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 hover:bg-muted/50">
                      <span className="w-40 text-sm font-medium tabular-nums">{formatDateTime(h.startAt)}</span>
                      <span className="min-w-0 flex-1 truncate text-sm">
                        {h.case.caseRef} — {h.case.title}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {HEARING_TYPE_LABELS[h.hearingType]}
                        {h.court ? ` · ${h.court.name}` : ''}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
      <LawyerFormDialog open={editing} onOpenChange={setEditing} lawyer={l} />
      {can('lawyers:manage') ? <HandoverDialog open={handingOver} onOpenChange={setHandingOver} lawyer={l} /> : null}
    </>
  );
}
