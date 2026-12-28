'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Quest, Reward, UserQuest } from '@cafequest/types';
import { questPercent } from '@cafequest/domain';
import { joinQuest } from '@cafequest/api-client';
import { createClient } from '../../utils/supabase/client';
import { trackEvent } from '../../utils/analytics';
import { CheckIcon, CupIcon, GiftIcon, SparkleIcon } from '../../components/icons';

function typeLabel(type: Quest['type']): string {
  switch (type) {
    case 'owner_offer':
      return 'Café Offer';
    case 'category':
      return 'Category';
    case 'streak':
      return 'Streak';
    default:
      return 'Count';
  }
}

/** Quest progress rendered as a café loyalty stamp card (bar fallback for big targets). */
function StampCard({ progress, target }: { progress: number; target: number }) {
  if (target > 10) {
    const percent = questPercent({ progress, target });
    return (
      <>
        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${percent}%` }} />
        </div>
        <p className="muted mono" style={{ margin: 0 }}>
          {progress}/{target} — {percent}%
        </p>
      </>
    );
  }
  return (
    <div className="stamp-row" role="img" aria-label={`${progress} of ${target} stamps`}>
      {Array.from({ length: target }, (_, i) => (
        <span key={i} className={i < progress ? 'stamp stamp--filled' : 'stamp'}>
          {i < progress && <CupIcon size={18} />}
        </span>
      ))}
    </div>
  );
}

export function QuestCard({
  quest,
  reward = null,
  enrollment,
  userId,
}: {
  quest: Quest;
  reward?: Reward | null;
  enrollment: UserQuest | null;
  userId: string | null;
}) {
  const router = useRouter();
  const [joined, setJoined] = useState(enrollment !== null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function join() {
    if (!userId) return;
    setBusy(true);
    setError(null);
    try {
      await joinQuest(createClient(), quest.id, userId);
      trackEvent('quest_joined', { questId: quest.id, questType: quest.type });
      setJoined(true);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not join quest.');
    } finally {
      setBusy(false);
    }
  }

  const completed = enrollment?.status === 'completed';
  const progress = enrollment?.progress ?? 0;
  const remaining = Math.max(0, quest.target - progress);

  return (
    <li className="quest-card">
      <div className="quest-card__meta">
        <span className="chip chip--linen">
          <SparkleIcon size={12} />
          {typeLabel(quest.type)}
          {quest.category ? ` · ${quest.category}` : ''}
        </span>
        <span className="chip chip--gold mono">+{quest.xp_reward} XP</span>
      </div>

      <h3 style={{ margin: '0.2rem 0 0' }}>{quest.title}</h3>
      {quest.description && <p className="muted" style={{ margin: 0 }}>{quest.description}</p>}

      {reward && (
        <div className="perk-ribbon">
          <GiftIcon size={15} />
          <span>
            Unlocks: <strong>{reward.label}</strong>
          </span>
          {reward.value && <span className="chip chip--gold mono">{reward.value}</span>}
        </div>
      )}

      <hr className="quest-card__divider" />

      <div className="quest-card__foot">
        {completed ? (
          <p
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
              color: 'var(--house)',
              fontWeight: 700,
              margin: 0,
            }}
          >
            <CheckIcon size={18} />
            Completed — +{quest.xp_reward} XP earned
          </p>
        ) : joined ? (
          <>
            <StampCard progress={progress} target={quest.target} />
            <p className="muted" style={{ margin: '0.35rem 0 0', fontSize: '0.88rem' }}>
              {progress} of {quest.target} stamps — {remaining} more to earn +{quest.xp_reward} XP.
            </p>
          </>
        ) : userId ? (
          <div className="form">
            <button type="button" onClick={join} disabled={busy}>
              {busy ? 'Joining…' : 'Join quest'}
            </button>
            {error && <p className="error">{error}</p>}
          </div>
        ) : (
          <p className="muted mono" style={{ margin: 0, fontSize: '0.85rem' }}>
            {quest.target} {quest.target === 1 ? 'stamp' : 'stamps'} to complete
          </p>
        )}
      </div>
    </li>
  );
}
