import {
  BarChart3,
  Briefcase,
  Building2,
  CalendarDays,
  ChevronsUpDown,
  FileText,
  Gavel,
  IndianRupee,
  Landmark,
  ClipboardCheck,
  ListChecks,
  LogOut,
  Menu,
  Moon,
  ScrollText,
  Settings,
  Sun,
  Timer,
  UserRound,
  Users,
} from 'lucide-react';
import { Suspense, useState, type ComponentType } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { toast } from 'sonner';
import type { PermissionKey } from '@lexflow/shared';
import { LoadingRows } from '@/components/common';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  SheetContent,
} from '@/components/ui/overlays';
import { Avatar, Badge } from '@/components/ui/surfaces';
import { VerifyEmailBanner, VerifyEmailGate, verificationOverdue } from '@/features/auth/VerifyEmail';
import { NotificationBell } from '@/features/notifications/NotificationBell';
import { GlobalSearch } from '@/features/search/GlobalSearch';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';

interface NavItem {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  permissions: PermissionKey[];
  /** Show when the member holds any (not all) of the permissions. */
  anyOf?: boolean;
}

const NAV: { section: string; items: NavItem[] }[] = [
  {
    section: 'Practice',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: BarChart3, permissions: ['org:read'] },
      { to: '/cases', label: 'Cases', icon: Briefcase, permissions: ['cases:read'] },
      { to: '/clients', label: 'Clients', icon: UserRound, permissions: ['clients:read'] },
      { to: '/hearings', label: 'Hearings', icon: Gavel, permissions: ['hearings:read', 'cases:read'] },
      {
        to: '/calendar',
        label: 'Court calendar',
        icon: CalendarDays,
        permissions: ['hearings:read', 'cases:read'],
      },
      { to: '/documents', label: 'Documents', icon: FileText, permissions: ['documents:read'] },
      { to: '/tasks', label: 'Tasks', icon: ListChecks, permissions: ['tasks:read'] },
      { to: '/compliance', label: 'Compliance', icon: ClipboardCheck, permissions: ['cases:read'] },
    ],
  },
  {
    section: 'Finance',
    items: [
      { to: '/time', label: 'Time & expenses', icon: Timer, permissions: ['time:write', 'billing:read'], anyOf: true },
      { to: '/billing', label: 'Billing', icon: IndianRupee, permissions: ['billing:read'] },
    ],
  },
  {
    section: 'Firm',
    items: [
      { to: '/team', label: 'Advocates & staff', icon: Users, permissions: ['lawyers:read'] },
      { to: '/courts', label: 'Courts', icon: Landmark, permissions: ['courts:read'] },
      { to: '/audit', label: 'Audit log', icon: ScrollText, permissions: ['audit:read'] },
      { to: '/settings', label: 'Settings', icon: Settings, permissions: [] },
    ],
  },
];

function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const { can, canAny, activeMembership } = useAuth();
  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex h-16 items-center gap-2.5 px-5">
        <img src="/favicon.svg" alt="" className="size-8" />
        <div className="leading-tight">
          <p className="font-serif text-lg font-semibold tracking-wide">LEXFLOW</p>
          <p className="text-[11px] text-sidebar-muted">Legal practice management</p>
        </div>
      </div>
      <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 pb-4">
        {NAV.map((group) => {
          const items = group.items.filter((i) => (i.anyOf ? canAny(...i.permissions) : can(...i.permissions)));
          if (items.length === 0) return null;
          return (
            <div key={group.section} className="mt-4">
              <p className="px-3 pb-1.5 text-[11px] font-semibold tracking-wider text-sidebar-muted uppercase">
                {group.section}
              </p>
              <ul className="grid gap-0.5">
                {items.map((item) => (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      onClick={onNavigate}
                      className={({ isActive }) =>
                        cn(
                          'flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors hover:bg-sidebar-active',
                          isActive
                            ? 'bg-sidebar-active font-medium text-white shadow-[inset_3px_0_0_var(--gold)]'
                            : 'text-sidebar-foreground/85',
                        )
                      }
                    >
                      <item.icon className="size-4 shrink-0" />
                      {item.label}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </nav>
      {activeMembership ? (
        <div className="border-t border-white/10 px-5 py-3 text-xs text-sidebar-muted">
          <p className="truncate font-medium text-sidebar-foreground">{activeMembership.organizationName}</p>
          <p className="truncate">{activeMembership.roleName}</p>
        </div>
      ) : null}
    </div>
  );
}

function OrgSwitcher() {
  const { user, activeMembership, switchOrganization } = useAuth();
  const navigate = useNavigate();
  const memberships = user?.memberships ?? [];
  if (!activeMembership) return null;
  if (memberships.length < 2) {
    return (
      <div className="hidden min-w-0 items-center gap-2 text-sm lg:flex">
        <Building2 className="size-4 text-muted-foreground" />
        <span className="max-w-56 truncate font-medium">{activeMembership.organizationName}</span>
      </div>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="max-w-36 sm:max-w-56" aria-label="Switch organization">
          <Building2 />
          <span className="truncate">{activeMembership.organizationName}</span>
          <ChevronsUpDown className="opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        <DropdownMenuLabel>Your organizations</DropdownMenuLabel>
        {memberships.map((m) => (
          <DropdownMenuItem
            key={m.organizationId}
            disabled={m.organizationId === activeMembership.organizationId}
            onSelect={async () => {
              try {
                await switchOrganization(m.organizationId);
                void navigate('/');
                toast.success(`Switched to ${m.organizationName}`);
              } catch (err) {
                toast.error(errorMessage(err));
              }
            }}
          >
            <Building2 />
            <span className="min-w-0 flex-1">
              <span className="block truncate">{m.organizationName}</span>
              <span className="block text-xs text-muted-foreground">{m.roleName}</span>
            </span>
            {m.organizationId === activeMembership.organizationId ? (
              <Badge tone="primary">Current</Badge>
            ) : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function UserMenu() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  if (!user) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="rounded-full focus-visible:outline-2 focus-visible:outline-ring"
          aria-label="Account menu"
        >
          <Avatar name={user.fullName} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-60">
        <DropdownMenuLabel className="font-normal">
          <p className="truncate text-sm font-medium text-foreground">{user.fullName}</p>
          <p className="truncate">{user.email}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void navigate('/settings/profile')}>
          <UserRound /> Profile & security
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void navigate('/settings')}>
          <Settings /> Firm settings
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={async () => {
            await logout();
            void navigate('/login', { replace: true });
          }}
        >
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AppShell() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { theme, toggle } = useTheme();
  const { user, reloadUser } = useAuth();
  const location = useLocation();
  // Captured once per mount; the API enforces the deadline on every request regardless.
  const [openedAt] = useState(() => Date.now());

  return (
    <div className="min-h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-card focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      <aside className="fixed inset-y-0 left-0 hidden w-64 lg:block print:hidden">
        <SidebarNav />
      </aside>
      <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent>
          <SidebarNav onNavigate={() => setMobileOpen(false)} />
        </SheetContent>
      </Dialog>

      <div className="lg:pl-64 print:pl-0">
        <header className="sticky top-0 z-40 flex h-16 print:hidden items-center gap-2 border-b bg-background/90 px-3 backdrop-blur sm:gap-3 sm:px-6">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-label="Open navigation"
            onClick={() => setMobileOpen(true)}
          >
            <Menu />
          </Button>
          <OrgSwitcher />
          <div className="flex min-w-0 flex-1 justify-end sm:justify-center">
            <GlobalSearch />
          </div>
          <NotificationBell />
          <Button
            variant="ghost"
            size="icon"
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            onClick={toggle}
          >
            {theme === 'dark' ? <Sun /> : <Moon />}
          </Button>
          <UserMenu />
        </header>
        {user && !user.emailVerified ? <VerifyEmailBanner user={user} /> : null}
        <main
          id="main"
          className="mx-auto w-full max-w-7xl px-3 py-5 sm:px-6 sm:py-6 print:max-w-none print:p-0"
        >
          {user && verificationOverdue(user, openedAt) ? (
            <VerifyEmailGate user={user} onRecheck={reloadUser} />
          ) : (
            <Suspense key={location.pathname} fallback={<LoadingRows rows={8} />}>
              <Outlet />
            </Suspense>
          )}
        </main>
      </div>
    </div>
  );
}
