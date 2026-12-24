import Link from 'next/link';
import { redirect } from 'next/navigation';
import QRCode from 'qrcode';
import type { OwnerCafeStats, Quest } from '@cafequest/types';
import {
  getCafeQuests,
  getCafeRewards,
  getMyCafes,
  getMyCafeStats,
  getUnclaimedCafes,
  type OwnedReward,
} from '@cafequest/api-client';
import { createClient } from '../../utils/supabase/server';
import { getSessionUser } from '../../utils/supabase/session';
import { ArrowLeftIcon } from '../../components/icons';
import { CafeManagement } from './cafe-management';
import { ClaimCafeButton } from './claim-cafe-button';
import { CreateQuestForm } from './create-quest-form';
import { QrActions } from './qr-actions';

export const dynamic = 'force-dynamic';

function formatVisitDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default async function OwnerPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login?next=/owner');
  const supabase = await createClient();

  const city = process.env.NEXT_PUBLIC_DEFAULT_CITY ?? '';
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';

  const [myCafes, unclaimed, stats] = await Promise.all([
    getMyCafes(supabase, user.id),
    getUnclaimedCafes(supabase, city),
    getMyCafeStats(supabase).catch(() => [] as OwnerCafeStats[]),
  ]);

  const cafeIds = myCafes.map((c) => c.id);
  const [cafesWithQr, cafeQuests, cafeRewards] = await Promise.all([
    Promise.all(
      myCafes.map(async (cafe) => {
        const checkInUrl = `${siteUrl}/checkin?cafe=${cafe.id}&token=${cafe.qr_secret}`;
        const qrDataUrl = await QRCode.toDataURL(checkInUrl, { width: 240, margin: 1 });
        return { cafe, checkInUrl, qrDataUrl };
      })
    ),
    getCafeQuests(supabase, cafeIds).catch(() => [] as Quest[]),
    getCafeRewards(supabase, cafeIds).catch(() => [] as OwnedReward[]),
  ]);

  const statsByCafe = new Map(stats.map((s) => [s.cafeId, s]));
  const questsByCafe = new Map<string, Quest[]>();
  for (const q of cafeQuests) {
    if (!q.cafe_id) continue;
    const list = questsByCafe.get(q.cafe_id) ?? [];
    list.push(q);
    questsByCafe.set(q.cafe_id, list);
  }
  const rewardsByCafe = new Map<string, OwnedReward[]>();
  for (const r of cafeRewards) {
    const list = rewardsByCafe.get(r.cafe_id) ?? [];
    list.push(r);
    rewardsByCafe.set(r.cafe_id, list);
  }

  return (
    <main className="container">
      <Link href="/profile" className="back-link no-print">
        <ArrowLeftIcon size={16} />
        Profile
      </Link>
      <div className="page-head">
        <h1>Owner dashboard</h1>
        <p className="muted">
          Track foot traffic, print counter QR codes, and manage quests and perks. Signed in as{' '}
          {user.email}.
        </p>
      </div>

      <section>
        <h2>Your cafés</h2>
        {cafesWithQr.length === 0 && (
          <div className="empty-card">
            <p className="muted" style={{ margin: 0 }}>
              You don&apos;t manage any cafés yet — claim an unclaimed spot below.
            </p>
          </div>
        )}
        <div className="card-stack">
          {cafesWithQr.map(({ cafe, checkInUrl, qrDataUrl }) => {
            const st = statsByCafe.get(cafe.id);
            const myQuests = questsByCafe.get(cafe.id) ?? [];
            const myRewards = rewardsByCafe.get(cafe.id) ?? [];

            return (
              <article key={cafe.id} className="card">
                <div className="row-split" style={{ marginBottom: '1rem' }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.35rem' }}>{cafe.name}</h3>
                    {cafe.address && (
                      <p className="muted" style={{ margin: '0.2rem 0 0' }}>
                        {cafe.address}
                      </p>
                    )}
                  </div>
                  <span className={cafe.status === 'active' ? 'chip' : 'chip chip--gold'}>
                    {cafe.status}
                  </span>
                </div>

                <div className="stats-grid no-print" aria-label={`Check-in metrics for ${cafe.name}`}>
                  <div className="stat-box">
                    <span>Total check-ins</span>
                    <strong>{st?.totalCheckIns ?? 0}</strong>
                  </div>
                  <div className="stat-box">
                    <span>Last 7 days</span>
                    <strong>{st?.checkIns7d ?? 0}</strong>
                  </div>
                  <div className="stat-box">
                    <span>Unique explorers</span>
                    <strong>{st?.uniqueVisitors ?? 0}</strong>
                  </div>
                  <div className="stat-box">
                    <span>QR / GPS split</span>
                    <strong>
                      {st?.qrCheckIns ?? 0} / {st?.gpsCheckIns ?? 0}
                    </strong>
                  </div>
                </div>

                {st && st.recentCheckIns.length > 0 && (
                  <div className="recent-panel no-print">
                    <h4 className="manage-heading" style={{ marginBottom: '0.4rem' }}>
                      Recent visits
                    </h4>
                    <ul className="recent-list">
                      {st.recentCheckIns.map((visit) => (
                        <li key={visit.id}>
                          <strong>{visit.displayName}</strong>
                          <span className="chip chip--linen mono">{visit.method}</span>
                          <span className="muted mono" style={{ marginLeft: 'auto', fontSize: '0.78rem' }}>
                            {formatVisitDate(visit.createdAt)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="owner-grid">
                  <div className="qr-panel">
                    <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>
                      Place at the counter for instant check-ins.
                    </p>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={qrDataUrl}
                      alt={`Check-in QR for ${cafe.name}`}
                      width={240}
                      height={240}
                    />
                    <p className="qr-url">{checkInUrl}</p>
                    <QrActions url={checkInUrl} />
                  </div>

                  <div className="no-print">
                    <CreateQuestForm cafeId={cafe.id} rewards={myRewards} />
                  </div>
                </div>

                <hr className="quest-card__divider no-print" style={{ margin: '1.5rem 0 1.25rem' }} />

                <CafeManagement cafeId={cafe.id} quests={myQuests} rewards={myRewards} />
              </article>
            );
          })}
        </div>
      </section>

      <section className="no-print" style={{ marginTop: '2.5rem' }}>
        <h2>Claim a café</h2>
        {unclaimed.length === 0 ? (
          <p className="muted">No unclaimed cafés in {city || 'your city'}.</p>
        ) : (
          <ul className="cafe-grid">
            {unclaimed.map((c) => (
              <li
                key={c.id}
                className="card"
                style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}
              >
                <div>
                  <div className="row-split">
                    <h3 style={{ margin: 0 }}>{c.name}</h3>
                    {c.category && <span className="chip">{c.category}</span>}
                  </div>
                  {c.address && (
                    <p className="muted" style={{ margin: '0.25rem 0 0' }}>
                      {c.address}
                    </p>
                  )}
                </div>
                <div style={{ marginTop: 'auto' }}>
                  <ClaimCafeButton cafeId={c.id} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
