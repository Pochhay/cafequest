import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Quest } from '@cafequest/types';
import { getActiveQuests, getCafe } from '@cafequest/api-client';
import { isValidUuid } from '@cafequest/domain';
import { createClient } from '../../../utils/supabase/server';
import { getSessionUser } from '../../../utils/supabase/session';
import { CafeMapLoader } from '../../../components/cafe-map-loader';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ExternalLinkIcon,
  MapPinIcon,
  QrIcon,
  SparkleIcon,
} from '../../../components/icons';
import { CheckInButton } from './check-in-button';

export const dynamic = 'force-dynamic';

function questMatchesCafe(quest: Quest, cafeId: string, cafeCategory: string | null): boolean {
  if (quest.type === 'streak') return true;
  if (quest.type === 'category') return quest.category !== null && quest.category === cafeCategory;
  return quest.cafe_id === null || quest.cafe_id === cafeId;
}

export default async function CafePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isValidUuid(id)) notFound();
  const supabase = await createClient();

  const [cafe, user, activeQuests] = await Promise.all([
    getCafe(supabase, id),
    getSessionUser(),
    getActiveQuests(supabase).catch(() => [] as Quest[]),
  ]);
  if (!cafe) notFound();

  const matchingQuests = activeQuests.filter((q) => questMatchesCafe(q, cafe.id, cafe.category));
  const hasCoords = cafe.lat !== null && cafe.lng !== null;

  return (
    <main className="container reveal">
      <Link href="/cafes" className="back-link">
        <ArrowLeftIcon size={16} />
        All cafés
      </Link>

      <div className="split-layout">
        <section className="card">
          <div className="row-split">
            <h1 style={{ marginBottom: 0 }}>{cafe.name}</h1>
            {cafe.category && <span className="chip">{cafe.category}</span>}
          </div>
          {cafe.address && (
            <p className="muted" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.5rem' }}>
              <MapPinIcon size={16} />
              {cafe.address}
            </p>
          )}

          <ul className="receipt" aria-label="Café details">
            {cafe.city && (
              <li>
                <span>City</span>
                <span className="dots" />
                <strong>{cafe.city}</strong>
              </li>
            )}
            <li>
              <span>Coordinates</span>
              <span className="dots" />
              <strong>
                {hasCoords ? `${cafe.lat!.toFixed(5)}, ${cafe.lng!.toFixed(5)}` : 'QR only'}
              </strong>
            </li>
            <li>
              <span>First-visit bonus</span>
              <span className="dots" />
              <strong>+25 XP</strong>
            </li>
          </ul>

          <div style={{ marginTop: '1.35rem' }}>
            {user ? (
              <CheckInButton cafeId={cafe.id} />
            ) : (
              <p className="notice" style={{ margin: 0 }}>
                <Link href={`/login?next=${encodeURIComponent(`/cafes/${cafe.id}`)}`}>Log in</Link> to
                check in and earn XP here.
              </p>
            )}
          </div>
        </section>

        <aside className="card-stack">
          {hasCoords && (
            <div className="card">
              <div className="section-head" style={{ marginBottom: '0.75rem' }}>
                <h2 style={{ margin: 0, fontSize: '1.2rem' }}>Location</h2>
                <span className="chip">100m GPS zone</span>
              </div>
              <CafeMapLoader
                cafes={[cafe]}
                focusedCafe={cafe}
                showLocate={false}
                height="240px"
              />
              <div className="location-card__foot">
                <span className="mono muted" style={{ fontSize: '0.8rem' }}>
                  {cafe.lat!.toFixed(5)}, {cafe.lng!.toFixed(5)}
                </span>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${cafe.lat},${cafe.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="section-link"
                >
                  Open in Google Maps
                  <ExternalLinkIcon size={14} />
                </a>
              </div>
            </div>
          )}

          <div className="card">
            <h2 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <QrIcon size={20} />
              At the counter
            </h2>
            <p className="muted" style={{ marginBottom: '0.9rem' }}>
              Spot the CaféQuest QR card beside the register? Scan it with your phone camera for
              an instant counter-verified check-in. GPS check-in works within 100m.
            </p>
            <Link className="btn btn--ghost btn--sm" href="/checkin">
              <QrIcon size={15} />
              Open QR scanner
            </Link>
          </div>

          <div className="card">
            <div className="section-head" style={{ marginBottom: '0.75rem' }}>
              <h2 style={{ margin: 0, fontSize: '1.2rem' }}>Quests counted here</h2>
              <Link href="/quests" className="section-link">
                All quests
                <ArrowRightIcon size={14} />
              </Link>
            </div>
            {matchingQuests.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>No active quests match this café yet.</p>
            ) : (
              <ul className="receipt" style={{ marginTop: 0 }}>
                {matchingQuests.map((q) => (
                  <li key={q.id} style={{ padding: '0.42rem 0' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontFamily: 'var(--font-body)', fontWeight: 700 }}>
                      <SparkleIcon size={14} />
                      {q.title}
                    </span>
                    <span className="dots" />
                    <strong style={{ color: 'var(--gold-ink)' }}>+{q.xp_reward} XP</strong>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </main>
  );
}
