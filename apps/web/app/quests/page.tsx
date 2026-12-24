import Link from 'next/link';
import type { Quest, Reward, UserQuest } from '@cafequest/types';
import { getActiveQuests, getActiveRewards, getMyQuests } from '@cafequest/api-client';
import { createClient } from '../../utils/supabase/server';
import { getSessionUser } from '../../utils/supabase/session';
import { QuestCard } from './quest-card';

export const dynamic = 'force-dynamic';

export default async function QuestsPage() {
  const supabase = await createClient();
  const user = await getSessionUser();

  let quests: Quest[] = [];
  let rewards: Reward[] = [];
  let mine: UserQuest[] = [];
  let error: string | null = null;

  try {
    const [activeRows, rewardRows, myRows] = await Promise.all([
      getActiveQuests(supabase),
      getActiveRewards(supabase).catch(() => [] as Reward[]),
      user ? getMyQuests(supabase) : Promise.resolve([] as UserQuest[]),
    ]);
    quests = activeRows;
    rewards = rewardRows;
    mine = myRows;
  } catch (e) {
    error = e instanceof Error ? e.message : 'Unable to load quests right now. Please try again shortly.';
  }

  const mineByQuest = new Map(mine.map((uq) => [uq.quest_id, uq]));
  const rewardById = new Map(rewards.map((r) => [r.id, r]));
  const activeCount = mine.filter((uq) => uq.status === 'active').length;
  const completedCount = mine.filter((uq) => uq.status === 'completed').length;
  const openCount = Math.max(0, quests.length - activeCount - completedCount);

  return (
    <main className="container">
      <div className="page-head">
        <h1>Quests</h1>
        <p className="muted">Join a quest, then check in at cafés to stamp its card and claim bonus XP and perks.</p>
      </div>

      {!user && (
        <p className="notice" style={{ marginBottom: '1.5rem' }}>
          <Link href="/login?next=/quests">Log in</Link> to join quests and track progress on your passport.
        </p>
      )}

      {user && !error && quests.length > 0 && (
        <div className="meta-strip" aria-label="Quest summary">
          <div className="stat-pill">
            <span>Active</span>
            <strong>{activeCount}</strong>
          </div>
          <div className="stat-pill">
            <span>Completed</span>
            <strong>{completedCount}</strong>
          </div>
          <div className="stat-pill">
            <span>Open</span>
            <strong>{openCount}</strong>
          </div>
        </div>
      )}

      {error && <p className="error">{error}</p>}
      {!error && quests.length === 0 && (
        <div className="empty-card">
          <p className="muted" style={{ margin: 0 }}>No active quests right now — check back soon.</p>
        </div>
      )}
      {!error && quests.length > 0 && (
        <ul className="quest-grid">
          {quests.map((q) => (
            <QuestCard
              key={q.id}
              quest={q}
              reward={q.reward_id ? (rewardById.get(q.reward_id) ?? null) : null}
              enrollment={mineByQuest.get(q.id) ?? null}
              userId={user?.id ?? null}
            />
          ))}
        </ul>
      )}
    </main>
  );
}
