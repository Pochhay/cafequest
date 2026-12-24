import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getMyQuests, getMyRewards, getProfile, type UnlockedReward } from '@cafequest/api-client';
import { levelFromXp, rankForLevel, xpToNextLevel, xpForLevel } from '@cafequest/domain';
import { createClient } from '../../utils/supabase/server';
import { getSessionUser } from '../../utils/supabase/session';
import { safeDisplayName } from '../../utils/redirect';
import { CupIcon } from '../../components/icons';
import { ProfileActions } from './profile-actions';
import { RewardWallet } from './reward-wallet';

export const dynamic = 'force-dynamic';

export default async function ProfilePage() {
  const user = await getSessionUser();
  if (!user) redirect('/login?next=/profile');
  const supabase = await createClient();
  const defaultCity = process.env.NEXT_PUBLIC_DEFAULT_CITY || 'Phnom Penh';

  const [profile, checkInRes, myQuests, myRewards] = await Promise.all([
    getProfile(supabase, user.id),
    supabase.from('check_in').select('*', { count: 'exact', head: true }).eq('user_id', user.id),
    getMyQuests(supabase).catch(() => []),
    getMyRewards(supabase).catch(() => [] as UnlockedReward[]),
  ]);

  if (!profile) {
    return (
      <main className="container container--narrow">
        <h1>Profile</h1>
        <p className="error">Profile not found — has the database trigger run?</p>
      </main>
    );
  }

  const level = levelFromXp(profile.xp);
  const rank = rankForLevel(level);
  const toNext = xpToNextLevel(profile.xp);
  const levelStart = xpForLevel(level);
  const levelSpan = xpForLevel(level + 1) - levelStart;
  const percent = levelSpan > 0 ? Math.round(((profile.xp - levelStart) / levelSpan) * 100) : 0;
  const completedQuests = myQuests.filter((q) => q.status === 'completed').length;
  const displayName = safeDisplayName(profile.display_name, 'Explorer');

  return (
    <main className="container reveal">
      <div className="page-head">
        <h1>{displayName}</h1>
        <p className="muted">Signed in as {user.email}</p>
      </div>

      <div className="split-layout">
        <div className="card-stack">
          <section className="passport-card" aria-label="Explorer passport status">
            <div className="passport-card__top">
              <div>
                <p className="passport-card__kicker">{rank}</p>
                <p className="passport-card__title">Level {level}</p>
              </div>
              <span className="passport-emblem" aria-hidden="true">
                <CupIcon size={20} />
              </span>
            </div>

            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${percent}%` }} />
            </div>
            <p className="mono" style={{ fontSize: '0.84rem', color: 'var(--on-dark-soft)', margin: 0 }}>
              {toNext} XP to level {level + 1}
            </p>

            <hr className="passport-perforation" />

            <ul className="passport-receipt" aria-label="Your stats">
              <li>
                <span>Total XP</span>
                <span className="dots" />
                <strong className="gold">{profile.xp.toLocaleString()}</strong>
              </li>
              <li>
                <span>Check-ins</span>
                <span className="dots" />
                <strong>{checkInRes.count ?? 0}</strong>
              </li>
              <li>
                <span>Completed quests</span>
                <span className="dots" />
                <strong>{completedQuests}</strong>
              </li>
              <li>
                <span>Rewards unlocked</span>
                <span className="dots" />
                <strong className="gold">{myRewards.length}</strong>
              </li>
              <li>
                <span>City</span>
                <span className="dots" />
                <strong>{profile.city ?? defaultCity}</strong>
              </li>
            </ul>
          </section>

          <div className="hero-actions" style={{ marginTop: 0 }}>
            <Link className="btn" href="/quests">
              My quests
            </Link>
            <Link className="btn btn--ghost" href="/cafes">
              Browse cafés
            </Link>
          </div>
        </div>

        <ProfileActions
          userId={user.id}
          initialDisplayName={displayName}
          initialCity={profile.city ?? ''}
          defaultCity={defaultCity}
        />
      </div>

      <section id="rewards" style={{ marginTop: '2.75rem' }}>
        <div className="section-head">
          <h2>Rewards wallet</h2>
          <span className="chip chip--gold mono">
            {myRewards.filter((r) => !r.userReward.redeemed).length} ready
          </span>
        </div>
        <RewardWallet rewards={myRewards} />
      </section>
    </main>
  );
}
