import { zodResolver } from '@hookform/resolvers/zod';
import { Link } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { PageHeader } from '@/features/dashboard/page-header';
import { changePasswordSchema, deleteAccountSchema, PASSWORD_MIN, profileSchema, type User } from '@/services/cloud/contract';
import { forgetAccount } from '@/services/cloud/runtime';
import { account, api, rememberAccount } from '@/services/repository';
import { toast } from '@/stores/toast-store';
import { problemText } from './auth-pages';

export function ProfilePage() {
  if (!account) return <PageHeader title="Profile" text="You are not signed in."><Link to="/sign-in" className="font-medium text-primary-fg hover:underline">Sign in</Link></PageHeader>;
  return (
    <div className="max-w-md">
      <title>Profile · InkFlow</title>
      <PageHeader title="Profile" text={account.email} />
      <Section title="Name"><NameForm user={account} /></Section>
      <Section title="Password"><PasswordForm /></Section>
      <Section title="Delete account"><DeleteAccount /></Section>
    </div>
  );
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="mb-10"><h2 className="mb-3 text-[15px] font-semibold">{title}</h2>{children}</section>
);

function NameForm({ user }: { user: User }) {
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(profileSchema), defaultValues: { name: user.name } });
  const submit = handleSubmit(({ name }) => api.rename(name).then((next) => {
    rememberAccount(next);
    location.reload();
  }, (error: unknown) => setError('name', { message: problemText(error) })));
  return (
    <form noValidate onSubmit={(e) => void submit(e)} className="space-y-3">
      <Field label="Shown to people you share boards with" autoComplete="name" error={errors.name?.message} {...register('name')} />
      <Button type="submit" variant="outline" size="md" disabled={isSubmitting}>Save name</Button>
    </form>
  );
}

function PasswordForm() {
  const { register, handleSubmit, setError, reset, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(changePasswordSchema), defaultValues: { current: '', next: '' } });
  const submit = handleSubmit(({ current, next }) => api.changePassword(current, next).then(() => {
    reset();
    toast('Password changed. Your other devices were signed out.');
  }, (error: unknown) => setError('current', { message: problemText(error) })));
  return (
    <form noValidate onSubmit={(e) => void submit(e)} className="space-y-3">
      <Field label="Current password" type="password" autoComplete="current-password" error={errors.current?.message} {...register('current')} />
      <Field label="New password" type="password" autoComplete="new-password" hint={`At least ${PASSWORD_MIN} characters. This signs out your other devices.`} error={errors.next?.message} {...register('next')} />
      <Button type="submit" variant="outline" size="md" disabled={isSubmitting}>Change password</Button>
    </form>
  );
}

function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(deleteAccountSchema), defaultValues: { password: '' } });
  const submit = handleSubmit(({ password }) => api.deleteAccount(password).then(forgetAccount, (error: unknown) => setError('password', { message: problemText(error) })));
  return (
    <>
      <p className="mb-3 text-muted">Deletes your account and every board you own, also for the people you shared them with. Export what you want to keep first.</p>
      <Button variant="outline" size="md" className="text-danger" onClick={() => setOpen(true)}>Delete account…</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Delete your account?" description="Your boards and their history will be gone. This cannot be undone." className="max-w-sm">
        <form noValidate onSubmit={(e) => void submit(e)} className="space-y-4 px-5 pb-5">
          <Field label="Password" type="password" autoComplete="current-password" autoFocus error={errors.password?.message} {...register('password')} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="md" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" variant="danger" size="md" disabled={isSubmitting}>Delete account</Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
