import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Logo } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/fields';
import { messageOf } from '@/lib/utils';
import { lastLogo, paintBrowser } from '@/look';
import { auth, useSession } from '@/session';

function Entry({ title, children }: { title: string; children: ReactNode }) {
  const [logo] = useState(lastLogo);
  useEffect(() => paintBrowser(logo), [logo]);
  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-sm content-center gap-6 px-6 py-12">
      <Logo logo={logo} className="size-16" />
      <h1>{title}</h1>
      {children}
    </main>
  );
}

/** Signing in, or making an account where that is allowed. The very first start goes straight to making one. */
export function EntryPage({ email, unreachable }: { email: string; unreachable?: boolean }) {
  const [creating, setCreating] = useState(false);
  const { data: entry, isPending } = useQuery({ queryKey: ['entry'], queryFn: () => auth.entry(), retry: false });
  if (isPending) return <p className="sr-only" role="status">Loading</p>;
  if (entry?.firstStart) return <SignUpPage />;
  if (creating) return <SignUpPage onSignIn={() => setCreating(false)} />;
  return <SignInPage email={email} unreachable={unreachable} onSignUp={entry?.signUpOpen ? () => setCreating(true) : undefined} />;
}

const signInSchema = z.object({
  email: z.email('Enter your email address'),
  password: z.string().min(1, 'Enter your password'),
});

function SignInPage({ email, unreachable, onSignUp }: { email: string; unreachable?: boolean; onSignUp?: () => void }) {
  const { signIn, retry } = useSession();
  const [failure, setFailure] = useState<string>();
  const form = useForm({ resolver: zodResolver(signInSchema), defaultValues: { email, password: '' } });
  const { errors, isSubmitting } = form.formState;

  return (
    <Entry title="Sign in to Personal OS">
      {unreachable && (
        <p role="alert" className="text-warning">
          The sign-in service can’t be reached. Check your connection.{' '}
          <Button variant="link" size="inline" onClick={retry}>Try again</Button>
        </p>
      )}
      <form
        noValidate
        className="grid gap-4"
        onSubmit={form.handleSubmit(async (values) => {
          setFailure(undefined);
          await signIn(values.email, values.password).catch((error) => setFailure(messageOf(error)));
        })}
      >
        <Field label="Email" error={errors.email?.message}>
          {(props) => <Input type="email" autoComplete="username" {...props} {...form.register('email')} />}
        </Field>
        <Field label="Password" error={errors.password?.message}>
          {(props) => <Input type="password" autoComplete="current-password" {...props} {...form.register('password')} />}
        </Field>
        {failure && <p role="alert" className="text-destructive">{failure}</p>}
        <Button type="submit" disabled={isSubmitting}>{isSubmitting ? 'Signing in…' : 'Sign in'}</Button>
      </form>
      {onSignUp && <p className="text-muted-foreground">New here? <Button variant="link" size="inline" onClick={onSignUp}>Create an account</Button></p>}
    </Entry>
  );
}

const signUpSchema = z.object({
  name: z.string().trim().min(1, 'Enter your name').max(80, 'Use at most 80 characters'),
  email: z.email('Enter your email address'),
  password: z.string().min(12, 'Use at least 12 characters').max(128, 'Use at most 128 characters'),
  repeat: z.string(),
}).refine((value) => value.password === value.repeat, { path: ['repeat'], message: 'The passwords don’t match' });

function SignUpPage({ onSignIn }: { onSignIn?: () => void }) {
  const { signUp } = useSession();
  const [failure, setFailure] = useState<string>();
  const form = useForm({ resolver: zodResolver(signUpSchema), defaultValues: { name: '', email: '', password: '', repeat: '' } });
  const { errors, isSubmitting } = form.formState;
  return (
    <Entry title="Create your account">
      <p className="text-muted-foreground">Your tasks, notes and money stay in your own account. Other accounts here can’t open them.</p>
      <form
        noValidate
        className="grid gap-4"
        onSubmit={form.handleSubmit(async ({ name, email, password }) => {
          setFailure(undefined);
          await signUp({ name, email, password }).catch((error) => setFailure(messageOf(error)));
        })}
      >
        <Field label="Your name" error={errors.name?.message}>
          {(props) => <Input autoComplete="name" autoFocus {...props} {...form.register('name')} />}
        </Field>
        <Field label="Email" error={errors.email?.message}>
          {(props) => <Input type="email" autoComplete="username" {...props} {...form.register('email')} />}
        </Field>
        <Field label="Password" hint="At least 12 characters. It cannot be reset, so save it somewhere." error={errors.password?.message}>
          {(props) => <Input type="password" autoComplete="new-password" {...props} {...form.register('password')} />}
        </Field>
        <Field label="Repeat password" error={errors.repeat?.message}>
          {(props) => <Input type="password" autoComplete="new-password" {...props} {...form.register('repeat')} />}
        </Field>
        {failure && <p role="alert" className="text-destructive">{failure}</p>}
        <Button type="submit" disabled={isSubmitting}>{isSubmitting ? 'Creating…' : 'Create account'}</Button>
      </form>
      {onSignIn && <p className="text-muted-foreground">Already have an account? <Button variant="link" size="inline" onClick={onSignIn}>Sign in</Button></p>}
    </Entry>
  );
}
