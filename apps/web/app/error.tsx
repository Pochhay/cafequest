'use client';

import Link from 'next/link';
import { CupIcon } from '../components/icons';

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="container container--narrow reveal">
      <div className="card" style={{ textAlign: 'center', padding: '2.5rem 2rem' }}>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '52px',
            height: '52px',
            borderRadius: '50%',
            background: 'var(--danger-soft)',
            color: 'var(--danger)',
            marginBottom: '1rem',
          }}
          aria-hidden="true"
        >
          <CupIcon size={24} />
        </span>
        <h1 style={{ margin: '0 0 0.6rem' }}>Something spilled</h1>
        <p className="muted" style={{ maxWidth: '36ch', margin: '0 auto 1.5rem' }}>
          An unexpected error interrupted this page. Try reloading it or return home.
        </p>
        <div className="hero-actions" style={{ justifyContent: 'center', marginTop: 0 }}>
          <button type="button" className="btn" onClick={reset}>
            Try again
          </button>
          <Link className="btn btn--ghost" href="/">
            Back home
          </Link>
        </div>
      </div>
    </main>
  );
}
