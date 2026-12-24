'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { updateProfile } from '@cafequest/api-client';
import { createClient } from '../../utils/supabase/client';
import { CheckIcon, LogOutIcon } from '../../components/icons';

export function ProfileActions({
  userId,
  initialDisplayName,
  initialCity,
  defaultCity,
}: {
  userId: string;
  initialDisplayName: string;
  initialCity: string;
  defaultCity: string;
}) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState(initialDisplayName);
  const [city, setCity] = useState(initialCity || defaultCity);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    const cleanName = displayName.trim();
    const cleanCity = city.trim();
    if (!cleanName) {
      setError('Display name cannot be empty.');
      return;
    }
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      await updateProfile(createClient(), userId, {
        display_name: cleanName,
        city: cleanCity || null,
      });
      setSaved(true);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update profile.');
    } finally {
      setSaving(false);
    }
  }

  async function signOut() {
    setSigningOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      router.push('/');
      router.refresh();
    } catch {
      setSigningOut(false);
    }
  }

  return (
    <div className="card-stack">
      <section className="card">
        <h2 style={{ marginTop: 0 }}>Edit profile</h2>
        <p className="muted" style={{ marginTop: 0 }}>
          Shown on the public leaderboard. Avoid using your email address.
        </p>
        <form onSubmit={save} className="form" style={{ marginTop: '0.85rem' }}>
          <div className="field">
            <label htmlFor="profile-display-name">Display name</label>
            <input
              id="profile-display-name"
              type="text"
              required
              maxLength={40}
              value={displayName}
              onChange={(e) => {
                setDisplayName(e.target.value);
                setSaved(false);
              }}
            />
          </div>
          <div className="field">
            <label htmlFor="profile-city">City</label>
            <input
              id="profile-city"
              type="text"
              maxLength={60}
              placeholder={defaultCity}
              value={city}
              onChange={(e) => {
                setCity(e.target.value);
                setSaved(false);
              }}
            />
          </div>
          {error && <p className="error">{error}</p>}
          {saved && (
            <p className="notice" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', margin: 0 }}>
              <CheckIcon size={16} />
              Profile saved.
            </p>
          )}
          <button type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </form>
      </section>

      <section className="card">
        <h2 style={{ marginTop: 0 }}>Account</h2>
        <div className="hero-actions" style={{ marginTop: '0.75rem' }}>
          <Link className="btn btn--ghost btn--sm" href="/owner">
            Café owner tools
          </Link>
          <button
            type="button"
            className="btn btn--danger btn--sm"
            onClick={signOut}
            disabled={signingOut}
          >
            <LogOutIcon size={16} />
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      </section>
    </div>
  );
}
