'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '../../utils/supabase/client';
import { trackEvent } from '../../utils/analytics';
import { CheckIcon, CupIcon, GoogleIcon } from '../../components/icons';

type Mode = 'login' | 'signup';

const DEFAULT_CITY = process.env.NEXT_PUBLIC_DEFAULT_CITY || 'Phnom Penh';

/** Turn Supabase auth errors into instructions a person can act on. */
function friendlyError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('invalid login credentials')) {
    return 'Wrong email or password. If you signed up with an email link, use “Email me a login link” below.';
  }
  if (m.includes('already registered') || m.includes('already been registered')) {
    return 'This email already has an account — switch to “Log in”. Forgot the password? Use “Email me a login link”.';
  }
  if (m.includes('signups not allowed') || m.includes('otp_disabled')) {
    return 'No account for that email yet. Switch to “Create account” to sign up.';
  }
  if (m.includes('otp_expired') || m.includes('invalid or has expired')) {
    return 'That link had already been used or expired. Request a new one below — links work once, and only the newest one is valid.';
  }
  if (m.includes('rate limit') || m.includes('too many')) {
    return 'Too many attempts — wait a minute and try again.';
  }
  if (m.includes('provider is not enabled') || m.includes('unsupported provider')) {
    return 'Google sign-in is not enabled on this project yet — use email and password below.';
  }
  return message;
}

export function LoginForm({
  initialError,
  nextPath,
}: {
  initialError: string | null;
  nextPath: string;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [linkSent, setLinkSent] = useState(false);
  const [error, setError] = useState<string | null>(
    initialError ? friendlyError(initialError) : null
  );

  /** Preserve ?next= across the emailed link round-trip. */
  function callbackUrl() {
    return `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`;
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const supabase = createClient();
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
          setError(friendlyError(error.message));
          return;
        }
        trackEvent('user_signed_in', { method: 'password' });
      } else {
        const trimmedName = displayName.trim();
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: callbackUrl(),
            data: {
              ...(trimmedName ? { display_name: trimmedName } : {}),
              city: DEFAULT_CITY,
            },
          },
        });
        if (error) {
          setError(friendlyError(error.message));
          return;
        }
        trackEvent('user_signed_up', { method: 'password', city: DEFAULT_CITY });
        if (!data.session) {
          // Email confirmation is on for this project — no session until confirmed.
          setLinkSent(true);
          return;
        }
      }
      router.push(nextPath);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function signInWithGoogle() {
    setError(null);
    setBusy(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: callbackUrl() },
      });
      if (error) {
        setError(friendlyError(error.message));
        setBusy(false);
      }
    } catch (e) {
      setError(friendlyError(e instanceof Error ? e.message : 'Google sign-in failed.'));
      setBusy(false);
    }
  }

  async function sendMagicLink() {
    setError(null);
    setBusy(true);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false, emailRedirectTo: callbackUrl() },
    });
    setBusy(false);
    if (error) setError(friendlyError(error.message));
    else {
      trackEvent('user_signed_in', { method: 'magic_link_requested' });
      setLinkSent(true);
    }
  }

  if (linkSent) {
    return (
      <main className="container container--narrow reveal">
        <div className="page-head">
          <h1>Check your email</h1>
        </div>
        <div className="card">
          <p style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: 0 }}>
            <CheckIcon size={18} />
            A sign-in link is on its way to <strong>{email}</strong>.
          </p>
          <p className="muted">
            Open the newest email and click the link once — links are single-use, and a link
            from an older email will have expired.
          </p>
          <button
            type="button"
            className="btn btn--quiet"
            onClick={() => setLinkSent(false)}
            style={{ marginTop: '0.5rem' }}
          >
            Back to log in
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="container container--narrow reveal">
      <div className="page-head">
        <span className="eyebrow">
          <CupIcon size={13} />
          Explorer Passport
        </span>
        <h1>{mode === 'login' ? 'Welcome back' : 'Join the hunt'}</h1>
        <p className="muted">
          {mode === 'login'
            ? 'Log in to stamp quests and earn XP.'
            : `One account for check-ins, quests, and the ${DEFAULT_CITY} leaderboard.`}
        </p>
      </div>

      <div className="card">
        <button
          type="button"
          className="btn btn--ghost"
          style={{ width: '100%' }}
          onClick={signInWithGoogle}
          disabled={busy}
        >
          <GoogleIcon size={18} />
          Continue with Google
        </button>

        <div className="oauth-divider" aria-hidden="true">
          <span>or with email</span>
        </div>

        <form onSubmit={submit} className="form">
          <div className="segmented" role="group" aria-label="Log in or create account">
            <button
              type="button"
              className="seg-btn"
              aria-pressed={mode === 'login'}
              onClick={() => {
                setMode('login');
                setError(null);
              }}
            >
              Log in
            </button>
            <button
              type="button"
              className="seg-btn"
              aria-pressed={mode === 'signup'}
              onClick={() => {
                setMode('signup');
                setError(null);
              }}
            >
              Create account
            </button>
          </div>

          {mode === 'signup' && (
            <div className="field">
              <label htmlFor="display-name">Display name (optional)</label>
              <input
                id="display-name"
                type="text"
                autoComplete="nickname"
                placeholder="How you appear on the board"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
              />
            </div>
          )}

          <div className="field">
            <label htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              required
              minLength={6}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              placeholder={mode === 'signup' ? 'At least 6 characters' : 'Your password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {error && <p className="error">{error}</p>}

          <button type="submit" disabled={busy}>
            {busy ? 'One moment…' : mode === 'login' ? 'Log in' : 'Create account'}
          </button>

          <button
            type="button"
            className="btn--quiet"
            onClick={sendMagicLink}
            disabled={busy || !email}
          >
            Email me a login link instead
          </button>
        </form>
      </div>
    </main>
  );
}
