import { lazy, type ComponentType, type ReactNode } from 'react';
import { createBrowserRouter, Link, Navigate, Outlet, useLocation, useRouteError } from 'react-router';
import type { PermissionKey } from '@lexflow/shared';
import { ErrorState, LoadingRows } from '@/components/common';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { AppShell } from '@/layouts/AppShell';
import {
  AcceptInvitePage,
  ForgotPasswordPage,
  LoginPage,
  RegisterPage,
  ResetPasswordPage,
  VerifyEmailPage,
} from '@/features/auth/AuthPages';

/** Lazy-loads a named export so each area ships as its own chunk. */
function page<M extends Record<string, ComponentType>>(loader: () => Promise<M>, name: keyof M) {
  return lazy(async () => ({ default: (await loader())[name] as ComponentType }));
}

const Dashboard = page(() => import('@/features/dashboard/DashboardPage'), 'DashboardPage');
const Clients = page(() => import('@/features/clients/ClientsPages'), 'ClientsPage');
const ClientDetail = page(() => import('@/features/clients/ClientsPages'), 'ClientDetailPage');
const Cases = page(() => import('@/features/cases/CasesPage'), 'CasesPage');
const CaseDetail = page(() => import('@/features/cases/CaseDetailPage'), 'CaseDetailPage');
const Hearings = page(() => import('@/features/hearings/HearingsPages'), 'HearingsPage');
const HearingDetail = page(() => import('@/features/hearings/HearingsPages'), 'HearingDetailPage');
const Calendar = page(() => import('@/features/hearings/CalendarPage'), 'CalendarPage');
const DailyBoard = page(() => import('@/features/hearings/DailyBoardPage'), 'DailyBoardPage');
const Documents = page(() => import('@/features/documents/DocumentsPages'), 'DocumentsPage');
const DocumentDetail = page(() => import('@/features/documents/DocumentsPages'), 'DocumentDetailPage');
const Tasks = page(() => import('@/features/tasks/TasksPage'), 'TasksPage');
const Compliance = page(() => import('@/features/compliance/CompliancePage'), 'CompliancePage');
const Team = page(() => import('@/features/team/TeamPages'), 'TeamPage');
const LawyerDetail = page(() => import('@/features/team/TeamPages'), 'LawyerDetailPage');
const Courts = page(() => import('@/features/courts/CourtsPages'), 'CourtsPage');
const CourtDetail = page(() => import('@/features/courts/CourtsPages'), 'CourtDetailPage');
const Audit = page(() => import('@/features/audit/AuditPage'), 'AuditPage');
const Settings = page(() => import('@/features/settings/SettingsPage'), 'SettingsPage');
const Notifications = page(() => import('@/features/notifications/NotificationsPage'), 'NotificationsPage');
const Billing = page(() => import('@/features/billing/BillingPage'), 'BillingPage');
const InvoiceDetail = page(() => import('@/features/billing/InvoiceDetailPage'), 'InvoiceDetailPage');
const Time = page(() => import('@/features/time/TimePage'), 'TimePage');
const ConflictCheck = page(() => import('@/features/conflicts/ConflictCheckPage'), 'ConflictCheckPage');

function Splash() {
  return (
    <div
      className="flex min-h-dvh flex-col items-center justify-center gap-3 text-muted-foreground"
      aria-busy
    >
      <img src="/favicon.svg" alt="" className="size-12 animate-pulse" />
      <p className="text-sm">Opening LEXFLOW…</p>
    </div>
  );
}

function RequireAuth() {
  const { status, access } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <Splash />;
  if (status === 'anonymous')
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (!access) {
    return (
      <div className="flex min-h-dvh items-center justify-center p-6">
        <ErrorState
          error={
            new ApiError(
              403,
              'NO_MEMBERSHIP',
              'You are not an active member of any firm. Ask your administrator for an invitation.',
            )
          }
        />
      </div>
    );
  }
  return <Outlet />;
}

function PublicOnly() {
  const { status } = useAuth();
  if (status === 'loading') return <Splash />;
  return status === 'authenticated' ? <Navigate to="/" replace /> : <Outlet />;
}

/** First page the member's role can open: the dashboard for most roles, a narrower start otherwise. */
const HOME_ROUTES: { path: string; permissions: PermissionKey[] }[] = [
  { path: '/dashboard', permissions: ['org:read'] },
  { path: '/cases', permissions: ['cases:read'] },
  { path: '/tasks', permissions: ['tasks:read'] },
  { path: '/notifications', permissions: [] },
];

function useHomePath(): string {
  const { can } = useAuth();
  return HOME_ROUTES.find((r) => can(...r.permissions))?.path ?? '/notifications';
}

function HomeRedirect() {
  return <Navigate to={useHomePath()} replace />;
}

function Forbidden() {
  const { access } = useAuth();
  const home = useHomePath();
  return (
    <div className="flex flex-col items-center gap-3 py-16 text-center">
      <p className="font-serif text-5xl font-semibold text-muted-foreground">403</p>
      <p className="font-medium">Your role does not include access to this page.</p>
      <p className="max-w-md text-sm text-muted-foreground">
        You are signed in as{' '}
        <span className="font-medium text-foreground">{access?.roleName ?? 'a member'}</span>. If you need
        this page, ask your firm administrator to change your role.
      </p>
      <Button asChild variant="outline">
        <Link to={home}>Go to your home page</Link>
      </Button>
    </div>
  );
}

/** Opens the page when the member holds all listed permissions (or any of them, with `any`). */
function Guard({ permissions, any, children }: { permissions: PermissionKey[]; any?: boolean; children: ReactNode }) {
  const { can, canAny } = useAuth();
  return (any ? canAny(...permissions) : can(...permissions)) ? <>{children}</> : <Forbidden />;
}

function NotFound() {
  const home = useHomePath();
  return (
    <div className="flex flex-col items-center gap-3 py-16 text-center">
      <p className="font-serif text-5xl font-semibold text-muted-foreground">404</p>
      <p className="font-medium">This page does not exist.</p>
      <Button asChild variant="outline">
        <Link to={home}>Go to your home page</Link>
      </Button>
    </div>
  );
}

function RouteError() {
  const error = useRouteError();
  return (
    <div className="p-6">
      <ErrorState error={error} onRetry={() => window.location.reload()} />
    </div>
  );
}

const g = (permissions: PermissionKey[], el: ReactNode) => <Guard permissions={permissions}>{el}</Guard>;
/** Any-of gate: e.g. the timesheet opens for members who log time or who read billing. */
const gAny = (permissions: PermissionKey[], el: ReactNode) => (
  <Guard permissions={permissions} any>
    {el}
  </Guard>
);

export const router = createBrowserRouter([
  {
    errorElement: <RouteError />,
    children: [
      {
        element: <PublicOnly />,
        children: [
          { path: '/login', element: <LoginPage /> },
          { path: '/register', element: <RegisterPage /> },
          { path: '/forgot-password', element: <ForgotPasswordPage /> },
        ],
      },
      { path: '/reset-password', element: <ResetPasswordPage /> },
      { path: '/verify-email', element: <VerifyEmailPage /> },
      { path: '/invite/:token', element: <AcceptInvitePage /> },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <AppShell />,
            errorElement: <RouteError />,
            children: [
              { index: true, element: <HomeRedirect /> },
              { path: '/dashboard', element: g(['org:read'], <Dashboard />) },
              { path: '/clients', element: g(['clients:read'], <Clients />) },
              { path: '/clients/conflict-check', element: g(['clients:read'], <ConflictCheck />) },
              { path: '/clients/:id', element: g(['clients:read'], <ClientDetail />) },
              { path: '/cases', element: g(['cases:read'], <Cases />) },
              { path: '/cases/:id', element: g(['cases:read'], <CaseDetail />) },
              { path: '/hearings', element: g(['hearings:read', 'cases:read'], <Hearings />) },
              { path: '/hearings/board', element: g(['hearings:read', 'cases:read'], <DailyBoard />) },
              { path: '/hearings/:id', element: g(['hearings:read', 'cases:read'], <HearingDetail />) },
              { path: '/calendar', element: g(['hearings:read', 'cases:read'], <Calendar />) },
              { path: '/documents', element: g(['documents:read'], <Documents />) },
              { path: '/documents/:id', element: g(['documents:read'], <DocumentDetail />) },
              { path: '/tasks', element: g(['tasks:read'], <Tasks />) },
              { path: '/compliance', element: g(['cases:read'], <Compliance />) },
              { path: '/team', element: g(['lawyers:read'], <Team />) },
              { path: '/team/:id', element: g(['lawyers:read'], <LawyerDetail />) },
              { path: '/courts', element: g(['courts:read'], <Courts />) },
              { path: '/courts/:id', element: g(['courts:read'], <CourtDetail />) },
              { path: '/billing', element: g(['billing:read'], <Billing />) },
              { path: '/billing/invoices/:id', element: g(['billing:read'], <InvoiceDetail />) },
              { path: '/time', element: gAny(['time:write', 'billing:read'], <Time />) },
              { path: '/audit', element: g(['audit:read'], <Audit />) },
              { path: '/notifications', element: <Notifications /> },
              { path: '/settings', element: <Settings /> },
              { path: '/settings/:tab', element: <Settings /> },
              { path: '*', element: <NotFound /> },
            ],
          },
        ],
      },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);

export { LoadingRows };
