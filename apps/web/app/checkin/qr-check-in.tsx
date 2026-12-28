'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { recordCheckIn, type CheckInResult } from '@cafequest/api-client';
import { createClient } from '../../utils/supabase/client';
import { trackEvent } from '../../utils/analytics';
import { CheckIcon, GiftIcon, TrophyIcon } from '../../components/icons';

type State =
  | { phase: 'idle' }
  | { phase: 'submitting' }
  | {
      phase: 'done';
      xpAwarded: number;
      questsCompleted: CheckInResult['questsCompleted'];
      rewardsGranted: CheckInResult['rewardsGranted'];
    }
  | { phase: 'error'; message: string };

export function QrCheckIn({ cafeId, qrToken }: { cafeId: string; qrToken: string }) {
  const router = useRouter();
  const [state, setState] = useState<State>({ phase: 'idle' });

  async function checkIn() {
    setState({ phase: 'submitting' });
    try {
      const supabase = createClient();
      const result = await recordCheckIn(supabase, { cafeId, method: 'qr', qrToken });
      setState({
        phase: 'done',
        xpAwarded: result.xpAwarded,
        questsCompleted: result.questsCompleted,
        rewardsGranted: result.rewardsGranted,
      });
      trackEvent('check_in_completed', {
        cafeId,
        method: 'qr',
        xpAwarded: result.xpAwarded,
        questsCompletedCount: result.questsCompleted.length,
        rewardsGrantedCount: result.rewardsGranted.length,
      });
      for (const q of result.questsCompleted) {
        trackEvent('quest_completed', { questId: q.questId, xpReward: q.xpReward });
      }
      for (const r of result.rewardsGranted) {
        trackEvent('reward_unlocked', { rewardId: r.rewardId, kind: r.kind });
      }
      router.refresh();
    } catch (e) {
      setState({
        phase: 'error',
        message: e instanceof Error ? e.message : 'Check-in failed.',
      });
    }
  }

  if (state.phase === 'done') {
    return (
      <div className="success-card reveal">
        <div className="success-card__head">
          <CheckIcon size={20} />
          <strong>Checked in</strong>
        </div>
        <p className="xp">+{state.xpAwarded} XP</p>
        {state.questsCompleted.map((q) => (
          <p key={q.questId} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <TrophyIcon size={16} />
            Quest complete: <strong>{q.title}</strong>
          </p>
        ))}
        {state.rewardsGranted.map((r) => (
          <div key={r.rewardId} className="perk-ribbon" style={{ marginTop: '0.6rem' }}>
            <GiftIcon size={15} />
            <span>
              Reward unlocked at {r.cafeName}: <strong>{r.label}</strong>
            </span>
            <Link href="/profile#rewards" style={{ fontWeight: 700, marginLeft: 'auto' }}>
              View code
            </Link>
          </div>
        ))}
        <div className="hero-actions" style={{ marginTop: '1rem' }}>
          <Link className="btn btn--sm" href={state.rewardsGranted.length > 0 ? '/profile#rewards' : '/profile'}>
            {state.rewardsGranted.length > 0 ? 'Open rewards wallet' : 'View passport'}
          </Link>
          <Link className="btn btn--ghost btn--sm" href={`/cafes/${cafeId}`}>
            Back to café
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="form">
      <button type="button" onClick={checkIn} disabled={state.phase === 'submitting'}>
        {state.phase === 'submitting' ? 'Checking in…' : 'Confirm check-in'}
      </button>
      {state.phase === 'error' && <p className="error">{state.message}</p>}
    </div>
  );
}
