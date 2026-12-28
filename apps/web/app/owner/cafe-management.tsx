'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import type { Quest, RewardKind } from '@cafequest/types';
import {
  createReward,
  toggleQuestActive,
  toggleRewardActive,
  type OwnedReward,
} from '@cafequest/api-client';
import { createClient } from '../../utils/supabase/client';
import { trackEvent } from '../../utils/analytics';
import { GiftIcon, SparkleIcon } from '../../components/icons';

function formatKind(kind: RewardKind): string {
  switch (kind) {
    case 'free_item':
      return 'Free Item';
    case 'secret_menu':
      return 'Secret Menu';
    case 'discount':
      return 'Discount';
    default:
      return 'Badge';
  }
}

export function CafeManagement({
  cafeId,
  quests,
  rewards,
}: {
  cafeId: string;
  quests: Quest[];
  rewards: OwnedReward[];
}) {
  const router = useRouter();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [kind, setKind] = useState<RewardKind>('discount');
  const [label, setLabel] = useState('');
  const [value, setValue] = useState('');
  const [code, setCode] = useState('');
  const [creating, setCreating] = useState(false);
  const [createdMsg, setCreatedMsg] = useState<string | null>(null);

  const rewardById = new Map(rewards.map((r) => [r.id, r]));

  async function onToggleQuest(quest: Quest) {
    setBusyKey(`q-${quest.id}`);
    setActionError(null);
    try {
      await toggleQuestActive(createClient(), quest.id, !quest.active);
      router.refresh();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Could not update quest.');
    } finally {
      setBusyKey(null);
    }
  }

  async function onToggleReward(reward: OwnedReward) {
    setBusyKey(`r-${reward.id}`);
    setActionError(null);
    try {
      await toggleRewardActive(createClient(), reward.id, !reward.active);
      router.refresh();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Could not update reward.');
    } finally {
      setBusyKey(null);
    }
  }

  async function onCreateReward(e: FormEvent) {
    e.preventDefault();
    const cleanLabel = label.trim();
    if (!cleanLabel) return;
    setCreating(true);
    setCreatedMsg(null);
    setActionError(null);
    try {
      await createReward(createClient(), {
        cafeId,
        kind,
        label: cleanLabel,
        value: value.trim() || undefined,
        code: code.trim() || undefined,
      });
      trackEvent('owner_reward_created', {
        cafeId,
        kind,
        hasCode: Boolean(code.trim()),
      });
      setLabel('');
      setValue('');
      setCode('');
      setCreatedMsg('Reward created — attach it to a new quest above.');
      router.refresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not create reward.');
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="manage-split no-print">
      <section>
        <h4 className="manage-heading">
          <SparkleIcon size={15} />
          Café quests ({quests.length})
        </h4>
        {quests.length === 0 ? (
          <p className="muted" style={{ margin: 0, fontSize: '0.9rem' }}>
            No quests created for this café yet.
          </p>
        ) : (
          <ul className="manage-list">
            {quests.map((q) => {
              const attached = q.reward_id ? rewardById.get(q.reward_id) : null;
              return (
                <li key={q.id} className="manage-item">
                  <div className="manage-item__body">
                    <div className="row-split" style={{ alignItems: 'center' }}>
                      <strong>{q.title}</strong>
                      <span className={q.active ? 'chip' : 'chip chip--linen'}>
                        {q.active ? 'active' : 'paused'}
                      </span>
                    </div>
                    <p className="muted mono" style={{ margin: 0, fontSize: '0.78rem' }}>
                      {q.target} {q.target === 1 ? 'visit' : 'visits'} · +{q.xp_reward} XP
                      {attached ? ` · Perk: ${attached.label}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    disabled={busyKey === `q-${q.id}`}
                    onClick={() => onToggleQuest(q)}
                  >
                    {q.active ? 'Pause' : 'Resume'}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section>
        <h4 className="manage-heading">
          <GiftIcon size={15} />
          Rewards &amp; codes ({rewards.length})
        </h4>
        {rewards.length > 0 && (
          <ul className="manage-list" style={{ marginBottom: '1rem' }}>
            {rewards.map((r) => (
              <li key={r.id} className="manage-item">
                <div className="manage-item__body">
                  <div className="row-split" style={{ alignItems: 'center' }}>
                    <strong>{r.label}</strong>
                    <span className={r.active ? 'chip' : 'chip chip--linen'}>
                      {r.active ? 'active' : 'paused'}
                    </span>
                  </div>
                  <p className="muted mono" style={{ margin: 0, fontSize: '0.78rem' }}>
                    {formatKind(r.kind)}
                    {r.value ? ` · ${r.value}` : ''}
                    {r.code ? ` · Code: ${r.code}` : ' · No code'}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  disabled={busyKey === `r-${r.id}`}
                  onClick={() => onToggleReward(r)}
                >
                  {r.active ? 'Pause' : 'Resume'}
                </button>
              </li>
            ))}
          </ul>
        )}

        <form onSubmit={onCreateReward} className="form">
          <p className="muted" style={{ margin: 0, fontWeight: 700, fontSize: '0.88rem' }}>
            Add reward perk
          </p>
          <div className="field-row">
            <div className="field">
              <label htmlFor={`r-kind-${cafeId}`}>Kind</label>
              <select
                id={`r-kind-${cafeId}`}
                value={kind}
                onChange={(e) => setKind(e.target.value as RewardKind)}
              >
                <option value="discount">Discount</option>
                <option value="free_item">Free item</option>
                <option value="secret_menu">Secret menu</option>
                <option value="badge">Badge</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor={`r-value-${cafeId}`}>Badge value</label>
              <input
                id={`r-value-${cafeId}`}
                placeholder="15% OFF"
                value={value}
                onChange={(e) => setValue(e.target.value)}
              />
            </div>
          </div>
          <div className="field">
            <label htmlFor={`r-label-${cafeId}`}>Perk description</label>
            <input
              id={`r-label-${cafeId}`}
              required
              placeholder="15% off iced latte"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor={`r-code-${cafeId}`}>Secret code (private until unlocked)</label>
            <input
              id={`r-code-${cafeId}`}
              placeholder="LATTE15"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </div>
          <button type="submit" disabled={creating}>
            {creating ? 'Adding…' : 'Add reward'}
          </button>
          {createdMsg && <p className="notice" style={{ margin: 0 }}>{createdMsg}</p>}
        </form>
      </section>

      {actionError && <p className="error" style={{ gridColumn: '1 / -1', margin: 0 }}>{actionError}</p>}
    </div>
  );
}
