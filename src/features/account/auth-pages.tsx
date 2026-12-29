import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useSearch } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { Logo } from '@/components/layout/logo';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { PASSWORD_MIN, signInSchema, signUpSchema, type User } from '@/services/cloud/contract';
import { api, rememberAccount } from '@/services/repository';

/** A full page load, because the account decides which database the app opens. */
function enter(user: User, next: string | undefined): void {
  rememberAccount(user);
  location.assign(next ?? '/');
}

export const problemText = (error: unknown): string => (error instanceof Error ? error.message : 'That did not work. Try again.');

export function SignInPage() {
  const { next } = useSearch({ from: '/sign-in' });
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(signInSchema), defaultValues: { email: '', password: '' } });
  const submit = handleSubmit((values) => api.signIn(values).then((user) => enter(user, next), (error: unknown) => setError('root', { message: problemText(error) })));
  return (
    <AuthLayout title="Sign in" footer={<>New to InkFlow? <Link to="/sign-up" search={{ next }} className="font-medium text-primary-fg hover:underline">Create an account</Link></>}>
      <form noValidate onSubmit={(e) => void submit(e)} className="space-y-4">
        <Field label="Email" type="email" autoComplete="username" autoFocus error={errors.email?.message} {...register('email')} />
        <Field label="Password" type="password" autoComplete="current-password" error={errors.password?.message} {...register('password')} />
        <Submit busy={isSubmitting} problem={errors.root?.message}>Sign in</Submit>
      </form>
    </AuthLayout>
  );
}

export function SignUpPage() {
  const { next } = useSearch({ from: '/sign-up' });
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(signUpSchema), defaultValues: { name: '', email: '', password: '' } });
  const submit = handleSubmit((values) => api.signUp(values).then((user) => enter(user, next), (error: unknown) => setError('root', { message: problemText(error) })));
  return (
    <AuthLayout title="Create your account" footer={<>Already have one? <Link to="/sign-in" search={{ next }} className="font-medium text-primary-fg hover:underline">Sign in</Link></>}>
      <form noValidate onSubmit={(e) => void submit(e)} className="space-y-4">
        <Field label="Name" autoComplete="name" autoFocus error={errors.name?.message} {...register('name')} />
        <Field label="Email" type="email" autoComplete="username" error={errors.email?.message} {...register('email')} />
        <Field label="Password" type="password" autoComplete="new-password" hint={`At least ${PASSWORD_MIN} characters. It cannot be reset by email yet, so keep it safe.`} error={errors.password?.message} {...register('password')} />
        <Submit busy={isSubmitting} problem={errors.root?.message}>Create account</Submit>
      </form>
    </AuthLayout>
  );
}

const Submit = ({ busy, problem, children }: { busy: boolean; problem?: string; children: ReactNode }) => (
  <div>
    {problem && <p role="alert" className="mb-3 text-danger">{problem}</p>}
    <Button type="submit" variant="primary" size="md" className="h-10 w-full" disabled={busy}>{children}</Button>
  </div>
);

const AuthLayout = ({ title, footer, children }: { title: string; footer: ReactNode; children: ReactNode }) => (
  <main className="grid min-h-full place-items-center overflow-y-auto bg-surface p-6">
    <title>{`${title} · InkFlow`}</title>
    <div className="w-full max-w-sm">
      <div className="mb-8 flex items-center gap-2 text-[15px] font-semibold"><Logo /> InkFlow</div>
      <h1 className="mb-6 text-xl font-semibold">{title}</h1>
      {children}
      <p className="mt-6 text-muted">{footer}</p>
      <p className="mt-2 text-muted"><Link to="/" className="hover:text-fg hover:underline">Continue without an account</Link></p>
    </div>
  </main>
);
