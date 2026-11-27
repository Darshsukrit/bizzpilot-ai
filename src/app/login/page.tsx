'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Button } from '../../components/ui/button';
import { isSupabaseConfigured, supabase } from '../../../supabase/client';
import { useWorkspace } from '../../hooks/useWorkspace';
import { bizpilotFetch } from '../../lib/api';
import { ShieldCheck, LogIn, AlertCircle, Sparkles, CheckCircle2, Mail } from 'lucide-react';

type AuthMode = 'signin' | 'signup' | 'forgot' | 'reset';

function getSafeRedirect(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return '/';
  return raw;
}

export default function LoginPage() {
  const router = useRouter();
  const { user, loading: workspaceLoading, refetch } = useWorkspace();

  const [mode, setMode] = React.useState<AuthMode>('signin');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [infoMsg, setInfoMsg] = React.useState<string | null>(null);

  const [inviteToken, setInviteToken] = React.useState<string | null>(null);
  const [redirectTo, setRedirectTo] = React.useState<string>('/');

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    setRedirectTo(getSafeRedirect(params.get('next')));
    const inv = params.get('invite');
    if (inv) setInviteToken(inv);
    if (params.get('mode') === 'reset') setMode('reset');
    if (params.get('reason') === 'session_expired') {
      setInfoMsg('Your session expired. Please sign in again to continue.');
    }

    if (isSupabaseConfigured()) {
      const { data: listener } = supabase.auth.onAuthStateChange((event) => {
        if (event === 'PASSWORD_RECOVERY') {
          setMode('reset');
          setInfoMsg('Enter a new password for your account.');
        }
      });
      return () => listener.subscription.unsubscribe();
    }
  }, []);

  React.useEffect(() => {
    if (!workspaceLoading && user && mode !== 'reset') {
      if (inviteToken) {
        bizpilotFetch('invitations/accept', { method: 'POST', body: { token: inviteToken } }).then(() => {
          refetch().then(() => router.replace('/'));
        });
      } else {
        router.replace(redirectTo);
      }
    }
  }, [user, workspaceLoading, mode, inviteToken, redirectTo, router, refetch]);

  const performSignIn = async (signInEmail: string, signInPass: string) => {
    setLoading(true);
    setError(null);
    setInfoMsg(null);

    try {
      if (!isSupabaseConfigured()) {
        setError(
          'Supabase credentials are not configured in .env.local (NEXT_PUBLIC_BIZPILOT_SUPABASE_URL & NEXT_PUBLIC_BIZPILOT_SUPABASE_PUBLISHABLE_KEY).'
        );
        setLoading(false);
        return;
      }

      const { data, error: authError } = await supabase.auth.signInWithPassword({
        email: signInEmail,
        password: signInPass,
      });

      if (authError) {
        setError(authError.message);
        setLoading(false);
        return;
      }

      if (data.user && !data.user.email_confirmed_at) {
        setInfoMsg('Please verify your email address using the link sent to your inbox before creating workspaces.');
      }

      if (inviteToken) {
        await bizpilotFetch('invitations/accept', { method: 'POST', body: { token: inviteToken } });
      }

      await refetch();
      router.replace(redirectTo);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
      setLoading(false);
    }
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      setError('Please provide both email and password.');
      return;
    }
    await performSignIn(email, password);
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    if (!email || password.length < 8) {
      setError('Provide a valid email and a password of at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!isSupabaseConfigured()) {
      setError('Supabase is not configured in .env.local.');
      return;
    }
    setLoading(true);
    const emailRedirectTo = typeof window !== 'undefined' ? `${window.location.origin}/login` : undefined;
    const { data, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: emailRedirectTo ? { emailRedirectTo } : undefined,
    });
    setLoading(false);
    if (signUpError) {
      setError(signUpError.message);
      return;
    }
    if (data.session) {
      if (inviteToken) {
        await bizpilotFetch('invitations/accept', { method: 'POST', body: { token: inviteToken } });
      }
      await refetch();
      router.replace(redirectTo);
    } else {
      setInfoMsg('Account created. Check your email inbox and click the verification link before signing in.');
      setMode('signin');
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    if (!email) {
      setError('Enter your business email address.');
      return;
    }
    if (!isSupabaseConfigured()) {
      setError('Supabase is not configured in .env.local.');
      return;
    }
    setLoading(true);
    const resetRedirect = typeof window !== 'undefined' ? `${window.location.origin}/login?mode=reset` : undefined;
    const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: resetRedirect,
    });
    setLoading(false);
    if (resetErr) {
      setError(resetErr.message);
      return;
    }
    setInfoMsg('If an account exists for that email, a password reset link has been sent.');
  };

  const handlePasswordUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    if (password.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    const { error: updErr } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (updErr) {
      setError(updErr.message);
      return;
    }
    setInfoMsg('Password updated successfully. Redirecting...');
    await refetch();
    router.replace('/');
  };

  const handleDevDemoSignIn = async () => {
    if (process.env.NODE_ENV !== 'development') return;
    try {
      setLoading(true);
      setError(null);
      const res = await fetch('/api/dev-demo-creds');
      if (!res.ok) throw new Error('Demo credentials are only accessible in development mode.');
      const creds = await res.json();
      setEmail(creds.email);
      setPassword(creds.password);
      await performSignIn(creds.email, creds.password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo sign-in failed.');
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-[100svh] items-center justify-center p-4 bg-muted/30">
      <div className="w-full max-w-md space-y-4">
        <div className="text-center space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-primary">BizPilot AI</h1>
          <p className="text-xs text-muted-foreground uppercase tracking-widest font-mono">
            Commercial SaaS Decision Support
          </p>
        </div>

        <Card className="shadow-lg border-border">
          <CardHeader className="space-y-1">
            <CardTitle className="text-xl">
              {mode === 'signin'
                ? 'Sign in to your account'
                : mode === 'signup'
                  ? 'Create your account'
                  : mode === 'forgot'
                    ? 'Reset your password'
                    : 'Set a new password'}
            </CardTitle>
            <CardDescription>
              {inviteToken
                ? 'Sign in or create an account with your invited email to join the workspace.'
                : mode === 'signin'
                  ? 'Enter your business email and password to access your workspace'
                  : mode === 'signup'
                    ? 'Register with your business email (email verification required in production)'
                    : mode === 'forgot'
                      ? 'We will send a password recovery link to your email address'
                      : 'Choose a strong password (minimum 8 characters)'}
            </CardDescription>
          </CardHeader>

          <form
            onSubmit={
              mode === 'signin'
                ? handleSignIn
                : mode === 'signup'
                  ? handleSignUp
                  : mode === 'forgot'
                    ? handleForgotPassword
                    : handlePasswordUpdate
            }
          >
            <CardContent className="space-y-4">
              {error && (
                <div role="alert" className="flex items-start gap-2 rounded-md bg-destructive/10 p-3 text-destructive text-sm">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {infoMsg && (
                <div role="status" className="flex items-start gap-2 rounded-md bg-emerald-500/10 border border-emerald-500/30 p-3 text-emerald-900 dark:text-emerald-200 text-sm">
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
                  <span>{infoMsg}</span>
                </div>
              )}

              {mode !== 'reset' && (
                <div className="space-y-1.5">
                  <label htmlFor="auth-email" className="text-xs font-semibold uppercase text-muted-foreground block">
                    Business Email
                  </label>
                  <Input
                    id="auth-email"
                    type="email"
                    placeholder="owner@business.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={loading}
                    required
                  />
                </div>
              )}

              {mode !== 'forgot' && (
                <div className="space-y-1.5">
                  <label htmlFor="auth-password" className="text-xs font-semibold uppercase text-muted-foreground block">
                    {mode === 'reset' ? 'New Password' : 'Password'}
                  </label>
                  <Input
                    id="auth-password"
                    type="password"
                    placeholder="••••••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={loading}
                    required
                  />
                </div>
              )}

              {(mode === 'signup' || mode === 'reset') && (
                <div className="space-y-1.5">
                  <label htmlFor="auth-confirm-password" className="text-xs font-semibold uppercase text-muted-foreground block">
                    Confirm Password
                  </label>
                  <Input
                    id="auth-confirm-password"
                    type="password"
                    placeholder="••••••••••••"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    disabled={loading}
                    required
                  />
                </div>
              )}
            </CardContent>

            <CardFooter className="flex flex-col space-y-3">
              <Button type="submit" className="w-full" disabled={loading}>
                {mode === 'forgot' ? (
                  <span className="flex items-center gap-2">
                    <Mail className="h-4 w-4" />
                    {loading ? 'Sending...' : 'Send Reset Link'}
                  </span>
                ) : mode === 'signup' ? (
                  <span>{loading ? 'Creating account...' : 'Create Account'}</span>
                ) : mode === 'reset' ? (
                  <span>{loading ? 'Updating...' : 'Update Password'}</span>
                ) : (
                  <span className="flex items-center gap-2">
                    <LogIn className="h-4 w-4" />
                    {loading ? 'Signing in...' : 'Sign In'}
                  </span>
                )}
              </Button>

              <div className="flex flex-wrap items-center justify-between w-full text-xs text-muted-foreground gap-2">
                {mode === 'signin' ? (
                  <>
                    <button type="button" onClick={() => { setMode('signup'); setError(null); }} className="hover:underline text-primary">
                      Create an account
                    </button>
                    <button type="button" onClick={() => { setMode('forgot'); setError(null); }} className="hover:underline">
                      Forgot password?
                    </button>
                  </>
                ) : (
                  <button type="button" onClick={() => { setMode('signin'); setError(null); }} className="hover:underline text-primary">
                    Back to Sign In
                  </button>
                )}
              </div>

              {process.env.NODE_ENV === 'development' && mode === 'signin' && (
                <>
                  <div className="relative w-full my-1">
                    <div className="absolute inset-0 flex items-center">
                      <span className="w-full border-t border-border" />
                    </div>
                    <div className="relative flex justify-center text-[10px] uppercase tracking-wider">
                      <span className="bg-card px-2 text-muted-foreground font-semibold">Development Only</span>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full border-primary/30 text-primary hover:bg-primary/5 font-semibold"
                    onClick={handleDevDemoSignIn}
                    disabled={loading}
                  >
                    <Sparkles className="h-4 w-4 mr-2 text-amber-500" />
                    Quick Demo Login (Dev Only)
                  </Button>
                </>
              )}

              <div className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground pt-1">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                <span>Tenant-isolated with PostgreSQL Row Level Security</span>
              </div>

              <div className="flex items-center justify-center gap-3 text-[11px] text-muted-foreground">
                <Link href="/privacy" className="hover:underline">Privacy</Link>
                <span>·</span>
                <Link href="/terms" className="hover:underline">Terms</Link>
              </div>
            </CardFooter>
          </form>
        </Card>
      </div>
    </div>
  );
}
