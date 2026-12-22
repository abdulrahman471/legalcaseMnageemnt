import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, KeyRound, MailCheck, ShieldCheck, XCircle } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { z } from 'zod';
import { PASSWORD_POLICY } from '@lexflow/shared';
import { FormAlert } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form-controls';
import { Card } from '@/components/ui/surfaces';
import { api, errorMessage, request } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { applyServerErrors } from '@/lib/forms';

export const strongPassword = z.string().regex(PASSWORD_POLICY.pattern, PASSWORD_POLICY.description);

function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-sidebar p-10 text-sidebar-foreground lg:flex">
        <div className="flex items-center gap-3">
          <img src="/favicon.svg" alt="" className="size-10" />
          <span className="font-serif text-2xl font-semibold tracking-wide">LEXFLOW</span>
        </div>
        <div className="max-w-md">
          <p className="font-serif text-3xl leading-snug">Every matter, hearing and deadline of your chambers — in one secure place.</p>
          <ul className="mt-8 grid gap-3 text-sm text-sidebar-muted">
            {[
              'Case diary with CNR numbers, stages and next dates',
              'Hearing calendar that flags advocate double-bookings',
              'Private document vault with access logs',
              'Each firm’s data isolated — enforced down to the database',
            ].map((t) => (
              <li key={t} className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-gold" />
                {t}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-sidebar-muted">Built for Indian courts: Supreme Court, High Courts, District courts and tribunals.</p>
      </div>
      <div className="flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-md">
          <div className="mb-6 flex items-center gap-2 lg:hidden">
            <img src="/favicon.svg" alt="" className="size-8" />
            <span className="font-serif text-xl font-semibold">LEXFLOW</span>
          </div>
          <h1 className="font-serif text-2xl font-semibold">{title}</h1>
          {subtitle ? <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p> : null}
          <div className="mt-6">{children}</div>
          {footer ? <div className="mt-6 text-center text-sm text-muted-foreground">{footer}</div> : null}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Login
const loginSchema = z.object({ email: z.email('Enter a valid email'), password: z.string().min(1, 'Enter your password') });

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, setError, formState } = useForm<z.infer<typeof loginSchema>>({ resolver: zodResolver(loginSchema) });
  const from = (location.state as { from?: string } | null)?.from ?? '/';

  const onSubmit = handleSubmit(async (v) => {
    setFormError(null);
    try {
      await login(v.email, v.password);
      void navigate(from, { replace: true });
    } catch (err) {
      setFormError(applyServerErrors(err, setError));
    }
  });

  return (
    <AuthLayout
      title="Sign in"
      subtitle="Welcome back to your chambers."
      footer={
        <>
          New firm? <Link className="font-medium text-primary hover:underline" to="/register">Create an account</Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="grid gap-4" noValidate>
        <FormAlert message={formError} />
        <Field label="Email" htmlFor="email" error={formState.errors.email?.message}>
          <Input id="email" type="email" autoComplete="username" autoFocus {...register('email')} aria-invalid={!!formState.errors.email} />
        </Field>
        <Field label="Password" htmlFor="password" error={formState.errors.password?.message}>
          <Input id="password" type="password" autoComplete="current-password" {...register('password')} aria-invalid={!!formState.errors.password} />
        </Field>
        <div className="-mt-1 text-right">
          <Link to="/forgot-password" className="text-sm text-primary hover:underline">
            Forgot password?
          </Link>
        </div>
        <Button type="submit" loading={formState.isSubmitting} className="w-full">
          Sign in
        </Button>
      </form>
    </AuthLayout>
  );
}

// ---------------------------------------------------------------- Register
const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Enter your name'),
    organizationName: z.string().trim().min(2, 'Enter your firm or chambers name'),
    email: z.email('Enter a valid email'),
    phone: z.string().trim().optional(),
    password: strongPassword,
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Passwords do not match' });

export function RegisterPage() {
  const { register: signUp } = useAuth();
  const navigate = useNavigate();
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, setError, formState } = useForm<z.infer<typeof registerSchema>>({ resolver: zodResolver(registerSchema) });
  const e = formState.errors;

  const onSubmit = handleSubmit(async ({ confirm: _c, phone, ...v }) => {
    setFormError(null);
    try {
      await signUp({ ...v, ...(phone ? { phone } : {}) });
      void navigate('/', { replace: true });
    } catch (err) {
      setFormError(applyServerErrors(err, setError));
    }
  });

  return (
    <AuthLayout
      title="Create your firm"
      subtitle="You will be the owner of a new, private LEXFLOW workspace."
      footer={
        <>
          Already registered? <Link className="font-medium text-primary hover:underline" to="/login">Sign in</Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="grid gap-4" noValidate>
        <FormAlert message={formError} />
        <Field label="Your full name" htmlFor="fullName" error={e.fullName?.message} required>
          <Input id="fullName" autoComplete="name" {...register('fullName')} />
        </Field>
        <Field label="Firm / chambers name" htmlFor="organizationName" error={e.organizationName?.message} required>
          <Input id="organizationName" autoComplete="organization" {...register('organizationName')} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Work email" htmlFor="email" error={e.email?.message} required>
            <Input id="email" type="email" autoComplete="email" {...register('email')} />
          </Field>
          <Field label="Mobile (optional)" htmlFor="phone" error={e.phone?.message}>
            <Input id="phone" type="tel" autoComplete="tel" placeholder="+91" {...register('phone')} />
          </Field>
        </div>
        <Field label="Password" htmlFor="password" error={e.password?.message} hint={PASSWORD_POLICY.description} required>
          <Input id="password" type="password" autoComplete="new-password" {...register('password')} />
        </Field>
        <Field label="Confirm password" htmlFor="confirm" error={e.confirm?.message} required>
          <Input id="confirm" type="password" autoComplete="new-password" {...register('confirm')} />
        </Field>
        <Button type="submit" loading={formState.isSubmitting} className="w-full">
          Create firm account
        </Button>
        <p className="text-center text-xs text-muted-foreground">Use only information you are authorised to store. Do not upload real client data to demo environments.</p>
      </form>
    </AuthLayout>
  );
}

// ---------------------------------------------------------------- Forgot / reset password
export function ForgotPasswordPage() {
  const [sent, setSent] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<{ email: string }>({ resolver: zodResolver(z.object({ email: z.email('Enter a valid email') })) });
  const [formError, setFormError] = useState<string | null>(null);
  const onSubmit = handleSubmit(async ({ email }) => {
    setFormError(null);
    try {
      const r = await request<{ message: string }>('/auth/forgot-password', { method: 'POST', body: { email }, noRetry: true });
      setSent(r.data.message);
    } catch (err) {
      setFormError(errorMessage(err));
    }
  });
  return (
    <AuthLayout title="Reset your password" subtitle="We will email you a single-use link valid for 60 minutes." footer={<Link className="text-primary hover:underline" to="/login">Back to sign in</Link>}>
      {sent ? (
        <Card className="flex gap-3 p-4">
          <MailCheck className="size-5 shrink-0 text-success" />
          <p className="text-sm">{sent}</p>
        </Card>
      ) : (
        <form onSubmit={onSubmit} className="grid gap-4" noValidate>
          <FormAlert message={formError} />
          <Field label="Email" htmlFor="email" error={formState.errors.email?.message}>
            <Input id="email" type="email" autoComplete="email" autoFocus {...register('email')} />
          </Field>
          <Button type="submit" loading={formState.isSubmitting}>
            Send reset link
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}

const resetSchema = z.object({ password: strongPassword, confirm: z.string() }).refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Passwords do not match' });

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [done, setDone] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, setError, formState } = useForm<z.infer<typeof resetSchema>>({ resolver: zodResolver(resetSchema) });
  const onSubmit = handleSubmit(async ({ password }) => {
    setFormError(null);
    try {
      await request('/auth/reset-password', { method: 'POST', body: { token, password }, noRetry: true });
      setDone(true);
    } catch (err) {
      setFormError(applyServerErrors(err, setError));
    }
  });
  return (
    <AuthLayout title="Choose a new password" subtitle="For your security, every signed-in device will be signed out.">
      {!token ? (
        <FormAlert message="This reset link is incomplete. Request a new one." />
      ) : done ? (
        <Card className="grid gap-3 p-4">
          <p className="flex items-center gap-2 text-sm">
            <CheckCircle2 className="size-5 text-success" /> Password updated. All sessions were signed out.
          </p>
          <Button asChild>
            <Link to="/login">Sign in</Link>
          </Button>
        </Card>
      ) : (
        <form onSubmit={onSubmit} className="grid gap-4" noValidate>
          <FormAlert message={formError} />
          <Field label="New password" htmlFor="password" error={formState.errors.password?.message} hint={PASSWORD_POLICY.description}>
            <Input id="password" type="password" autoComplete="new-password" {...register('password')} />
          </Field>
          <Field label="Confirm password" htmlFor="confirm" error={formState.errors.confirm?.message}>
            <Input id="confirm" type="password" autoComplete="new-password" {...register('confirm')} />
          </Field>
          <Button type="submit" loading={formState.isSubmitting}>
            <KeyRound /> Update password
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}

// ---------------------------------------------------------------- Verify email
export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const { status, reloadUser } = useAuth();
  // A link without a token is known to be broken before any request is made.
  const [state, setState] = useState<'pending' | 'ok' | 'error'>(token ? 'pending' : 'error');
  const [message, setMessage] = useState(token ? '' : 'This verification link is incomplete.');
  const ran = useRef(false);
  useEffect(() => {
    if (ran.current || !token) return;
    ran.current = true;
    request('/auth/verify-email', { method: 'POST', body: { token }, noRetry: true })
      .then(() => {
        setState('ok');
        if (status === 'authenticated') void reloadUser();
      })
      .catch((err: unknown) => {
        setState('error');
        setMessage(errorMessage(err));
      });
  }, [token, status, reloadUser]);
  return (
    <AuthLayout title="Email verification">
      <Card className="grid gap-4 p-5">
        {state === 'pending' ? <p className="text-sm text-muted-foreground">Verifying…</p> : null}
        {state === 'ok' ? (
          <p className="flex items-center gap-2 text-sm">
            <CheckCircle2 className="size-5 text-success" /> Your email address is verified.
          </p>
        ) : null}
        {state === 'error' ? (
          <p className="flex items-center gap-2 text-sm">
            <XCircle className="size-5 text-destructive" /> {message}
          </p>
        ) : null}
        <Button asChild variant={state === 'ok' ? 'default' : 'outline'}>
          <Link to={status === 'authenticated' ? '/' : '/login'}>Continue</Link>
        </Button>
      </Card>
    </AuthLayout>
  );
}

// ---------------------------------------------------------------- Accept invitation
interface InvitePreview {
  organizationName: string;
  email: string;
  roleName: string;
  invitedBy: string | null;
  requiresAccountSetup: boolean;
  expiresAt: string;
}

export function AcceptInvitePage() {
  const { token = '' } = useParams();
  const { acceptInvite, status, user, logout } = useAuth();
  const navigate = useNavigate();
  const [formError, setFormError] = useState<string | null>(null);
  const preview = useQuery({
    queryKey: ['invite', token],
    queryFn: () => api.get<InvitePreview>(`/auth/invitations/${encodeURIComponent(token)}`),
    retry: false,
  });
  const needsSetup = preview.data?.requiresAccountSetup ?? false;
  const schema = needsSetup
    ? z.object({ fullName: z.string().trim().min(2, 'Enter your name'), password: strongPassword })
    : z.object({ fullName: z.string().optional(), password: z.string().min(1, 'Enter your current password') });
  const { register, handleSubmit, setError, formState } = useForm<{ fullName?: string; password: string }>({ resolver: zodResolver(schema) });

  const onSubmit = handleSubmit(async (v) => {
    setFormError(null);
    try {
      if (status === 'authenticated' && user?.email !== preview.data?.email) await logout();
      await acceptInvite({ token, password: v.password, ...(needsSetup ? { fullName: v.fullName } : {}) });
      void navigate('/', { replace: true });
    } catch (err) {
      setFormError(applyServerErrors(err, setError));
    }
  });

  return (
    <AuthLayout title="Join your firm" subtitle={preview.data ? `${preview.data.invitedBy ?? 'Your firm'} invited ${preview.data.email} to ${preview.data.organizationName} as ${preview.data.roleName}.` : undefined}>
      {preview.isLoading ? <p className="text-sm text-muted-foreground">Checking invitation…</p> : null}
      {preview.isError ? (
        <Card className="grid gap-3 p-4">
          <p className="flex items-center gap-2 text-sm">
            <XCircle className="size-5 text-destructive" /> {errorMessage(preview.error)}
          </p>
          <p className="text-sm text-muted-foreground">Ask the firm administrator to resend your invitation.</p>
        </Card>
      ) : null}
      {preview.data ? (
        <form onSubmit={onSubmit} className="grid gap-4" noValidate>
          <FormAlert message={formError} />
          {needsSetup ? (
            <Field label="Your full name" htmlFor="fullName" error={formState.errors.fullName?.message}>
              <Input id="fullName" autoComplete="name" {...register('fullName')} />
            </Field>
          ) : (
            <p className="text-sm text-muted-foreground">You already have a LEXFLOW account. Confirm with your password to add this firm.</p>
          )}
          <Field
            label={needsSetup ? 'Choose a password' : 'Your password'}
            htmlFor="password"
            error={formState.errors.password?.message}
            hint={needsSetup ? PASSWORD_POLICY.description : undefined}
          >
            <Input id="password" type="password" autoComplete={needsSetup ? 'new-password' : 'current-password'} {...register('password')} />
          </Field>
          <Button type="submit" loading={formState.isSubmitting}>
            Accept invitation
          </Button>
        </form>
      ) : null}
    </AuthLayout>
  );
}
