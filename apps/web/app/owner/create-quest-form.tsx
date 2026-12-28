'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { createQuest, type OwnedReward } from '@cafequest/api-client';
import { createClient } from '../../utils/supabase/client';
import { trackEvent } from '../../utils/analytics';

export function CreateQuestForm({
  cafeId,
  rewards = [],
}: {
  cafeId: string;
  rewards?: OwnedReward[];
}) {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [target, setTarget] = useState(1);
  const [xpReward, setXpReward] = useState(50);
  const [rewardId, setRewardId] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeRewards = rewards.filter((r) => r.active);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      await createQuest(createClient(), {
        cafeId,
        title,
        description: description || undefined,
        type: 'owner_offer',
        target,
        xpReward,
        rewardId: rewardId || null,
      });
      trackEvent('owner_quest_created', {
        cafeId,
        target,
        xpReward,
        hasReward: Boolean(rewardId),
      });
      setDone(true);
      setTitle('');
      setDescription('');
      setRewardId('');
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create quest.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="form">
      <h3 style={{ margin: 0 }}>New quest for this café</h3>
      <div className="field">
        <label htmlFor={`title-${cafeId}`}>Quest title</label>
        <input
          id={`title-${cafeId}`}
          required
          placeholder="Visit us 3 times"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor={`desc-${cafeId}`}>Description (optional)</label>
        <input
          id={`desc-${cafeId}`}
          placeholder="What do regulars get?"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>
      <div className="field-row">
        <div className="field">
          <label htmlFor={`target-${cafeId}`}>Check-ins required</label>
          <input
            id={`target-${cafeId}`}
            type="number"
            min={1}
            max={100}
            value={target}
            onChange={(e) => setTarget(Number(e.target.value))}
          />
        </div>
        <div className="field">
          <label htmlFor={`xp-${cafeId}`}>XP reward</label>
          <input
            id={`xp-${cafeId}`}
            type="number"
            min={10}
            max={1000}
            step={10}
            value={xpReward}
            onChange={(e) => setXpReward(Number(e.target.value))}
          />
        </div>
      </div>
      {activeRewards.length > 0 && (
        <div className="field">
          <label htmlFor={`reward-${cafeId}`}>Attach reward perk (optional)</label>
          <select
            id={`reward-${cafeId}`}
            value={rewardId}
            onChange={(e) => setRewardId(e.target.value)}
          >
            <option value="">XP only (no perk)</option>
            {activeRewards.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
                {r.value ? ` (${r.value})` : ''}
              </option>
            ))}
          </select>
        </div>
      )}
      <button type="submit" disabled={busy}>
        {busy ? 'Creating…' : 'Create quest'}
      </button>
      {done && <p className="notice" style={{ margin: 0 }}>Quest created — it is now live on the quests page.</p>}
      {error && <p className="error" style={{ margin: 0 }}>{error}</p>}
    </form>
  );
}
