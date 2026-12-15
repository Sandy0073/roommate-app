import { useState, type ReactNode } from 'react';
import { Link as RouterLink, Navigate, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Alert, Box, Button, Link, Paper } from '@mui/material';
import { Typography } from '@/components/Typography';
import { Stack } from '@/components/Stack';
import { TextField } from '@/components/TextField';
import { supabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/errors';
import { passwordSchema } from '@/utils/validation';
import { useAuth } from './AuthProvider';

function Shell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <Box sx={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', p: 2, bgcolor: 'background.default' }}>
      <Box sx={{ width: '100%', maxWidth: 420 }}>
        <Stack direction="row" spacing={1.5} alignItems="center" justifyContent="center" sx={{ mb: 3 }}>
          <Box component="img" src="/icons/favicon.svg" alt="" sx={{ width: 40, height: 40 }} />
          <Typography variant="h5">RoomMate</Typography>
        </Stack>
        <Paper sx={{ p: { xs: 2.5, sm: 4 }, borderRadius: 2 }}>
          <Typography variant="h5" gutterBottom>{title}</Typography>
          <Typography color="text.secondary" sx={{ mb: 3 }}>{subtitle}</Typography>
          {children}
        </Paper>
      </Box>
    </Box>
  );
}

const loginSchema = z.object({ email: z.string().trim().email('Enter a valid email'), password: z.string().min(1, 'Enter your password') });
export function LoginPage() {
  const { user } = useAuth(); const nav = useNavigate(); const [err, setErr] = useState('');
  const f = useForm({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' } });
  if (user) return <Navigate to="/" replace />;
  return (
    <Shell title="Welcome back" subtitle="Sign in to your shared room.">
      <form noValidate onSubmit={f.handleSubmit(async (v) => {
        setErr('');
        const { error } = await supabase.auth.signInWithPassword(v);
        if (error) setErr(/invalid login/i.test(error.message) ? 'Incorrect email or password.' : errorMessage(error)); else nav('/', { replace: true });
      })}>
        <Stack spacing={2}>
          {err && <Alert severity="error">{err}</Alert>}
          <TextField label="Email" type="email" autoComplete="email" {...f.register('email')} error={!!f.formState.errors.email} helperText={f.formState.errors.email?.message} />
          <TextField label="Password" type="password" autoComplete="current-password" {...f.register('password')} error={!!f.formState.errors.password} helperText={f.formState.errors.password?.message} />
          <Button type="submit" variant="contained" size="large" disabled={f.formState.isSubmitting}>{f.formState.isSubmitting ? 'Signing in…' : 'Sign in'}</Button>
          <Stack direction="row" justifyContent="space-between">
            <Link component={RouterLink} to="/forgot-password" variant="body2">Forgot password?</Link>
            <Link component={RouterLink} to="/register" variant="body2">Create account</Link>
          </Stack>
        </Stack>
      </form>
    </Shell>
  );
}

const regSchema = z.object({ name: z.string().trim().min(2, 'Enter your name').max(80), email: z.string().trim().email('Enter a valid email'), password: passwordSchema });
export function RegisterPage() {
  const { user } = useAuth(); const [err, setErr] = useState(''); const [sent, setSent] = useState(false);
  const f = useForm({ resolver: zodResolver(regSchema), defaultValues: { name: '', email: '', password: '' } });
  if (user) return <Navigate to="/" replace />;
  if (sent) return <Shell title="Check your email" subtitle="We sent a confirmation link. Open it, then sign in."><Button component={RouterLink} to="/login" variant="contained" fullWidth>Back to sign in</Button></Shell>;
  return (
    <Shell title="Create your account" subtitle="Each member uses their own account.">
      <form noValidate onSubmit={f.handleSubmit(async (v) => {
        setErr('');
        const { data, error } = await supabase.auth.signUp({ email: v.email, password: v.password, options: { data: { full_name: v.name }, emailRedirectTo: 'https://roommate-app-eta.vercel.app' } });
        if (error) setErr(errorMessage(error)); else if (!data.session) setSent(true);
      })}>
        <Stack spacing={2}>
          {err && <Alert severity="error">{err}</Alert>}
          <TextField label="Full name" autoComplete="name" {...f.register('name')} error={!!f.formState.errors.name} helperText={f.formState.errors.name?.message} />
          <TextField label="Email" type="email" autoComplete="email" {...f.register('email')} error={!!f.formState.errors.email} helperText={f.formState.errors.email?.message} />
          <TextField label="Password" type="password" autoComplete="new-password" {...f.register('password')} error={!!f.formState.errors.password} helperText={f.formState.errors.password?.message ?? 'At least 8 characters'} />
          <Button type="submit" variant="contained" size="large" disabled={f.formState.isSubmitting}>{f.formState.isSubmitting ? 'Creating…' : 'Create account'}</Button>
          <Link component={RouterLink} to="/login" variant="body2" sx={{ textAlign: "center" }}>Already have an account? Sign in</Link>
        </Stack>
      </form>
    </Shell>
  );
}

export function ForgotPasswordPage() {
  const [err, setErr] = useState(''); const [sent, setSent] = useState(false);
  const f = useForm({ resolver: zodResolver(z.object({ email: z.string().trim().email('Enter a valid email') })), defaultValues: { email: '' } });
  return (
    <Shell title="Reset your password" subtitle="We will email you a reset link.">
      {sent ? <Alert severity="success">If an account exists for that email, a reset link is on its way.</Alert> : (
        <form noValidate onSubmit={f.handleSubmit(async (v) => {
          setErr('');
          const { error } = await supabase.auth.resetPasswordForEmail(v.email, { redirectTo: `${window.location.origin}/reset-password` });
          if (error) setErr(errorMessage(error)); else setSent(true);
        })}>
          <Stack spacing={2}>
            {err && <Alert severity="error">{err}</Alert>}
            <TextField label="Email" type="email" {...f.register('email')} error={!!f.formState.errors.email} helperText={f.formState.errors.email?.message} />
            <Button type="submit" variant="contained" size="large" disabled={f.formState.isSubmitting}>Send reset link</Button>
          </Stack>
        </form>
      )}
      <Link component={RouterLink} to="/login" variant="body2" sx={{ display: 'block', mt: 2, textAlign: 'center' }}>Back to sign in</Link>
    </Shell>
  );
}

export function ResetPasswordPage() {
  const { user, loading } = useAuth(); const nav = useNavigate(); const [err, setErr] = useState('');
  const f = useForm({ resolver: zodResolver(z.object({ password: passwordSchema })), defaultValues: { password: '' } });
  if (loading) return null;
  if (!user) return <Shell title="Link expired" subtitle="Open the latest reset link from your email, or request a new one."><Button component={RouterLink} to="/forgot-password" variant="contained" fullWidth>Request new link</Button></Shell>;
  return (
    <Shell title="Choose a new password" subtitle="Use at least 8 characters.">
      <form noValidate onSubmit={f.handleSubmit(async (v) => {
        const { error } = await supabase.auth.updateUser({ password: v.password });
        if (error) setErr(errorMessage(error)); else nav('/', { replace: true });
      })}>
        <Stack spacing={2}>
          {err && <Alert severity="error">{err}</Alert>}
          <TextField label="New password" type="password" autoComplete="new-password" {...f.register('password')} error={!!f.formState.errors.password} helperText={f.formState.errors.password?.message} />
          <Button type="submit" variant="contained" size="large" disabled={f.formState.isSubmitting}>Update password</Button>
        </Stack>
      </form>
    </Shell>
  );
}
