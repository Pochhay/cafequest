import Link from 'next/link';
import { CompassIcon } from '../components/icons';

export default function NotFound() {
  return (
    <main className="container container--narrow reveal">
      <div className="passport-card" style={{ textAlign: 'center', padding: '2.5rem 2rem' }}>
        <span
          className="passport-emblem"
          style={{ margin: '0 auto 1.1rem', width: '54px', height: '54px' }}
          aria-hidden="true"
        >
          <CompassIcon size={24} />
        </span>
        <p className="passport-card__kicker">404 · Not found</p>
        <h1 style={{ color: 'var(--on-dark)', margin: '0.35rem 0 0.75rem' }}>Off the map</h1>
        <p style={{ color: 'var(--on-dark-soft)', maxWidth: '34ch', margin: '0 auto 1.5rem' }}>
          We couldn&apos;t find that café, quest, or passport page. Head back to explore Phnom Penh.
        </p>
        <div className="hero-actions" style={{ justifyContent: 'center', marginTop: 0 }}>
          <Link className="btn btn--inverted" href="/cafes">
            Browse cafés
          </Link>
          <Link className="btn btn--ghost-dark" href="/">
            Back home
          </Link>
        </div>
      </div>
    </main>
  );
}
