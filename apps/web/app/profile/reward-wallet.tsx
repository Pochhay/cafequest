'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { redeemUserReward, type UnlockedReward } from '@cafequest/api-client';
import { createClient } from '../../utils/supabase/client';
import { trackEvent } from '../../utils/analytics';
import { CheckIcon, TicketIcon } from '../../components/icons';

function formatKind(kind: UnlockedReward['reward']['kind']): string {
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

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

function RewardTicket({ item }: { item: UnlockedReward }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [redeemedAt, setRedeemedAt] = useState<string | null>(
    item.userReward.redeemed ? (item.userReward.redeemed_at ?? item.userReward.granted_at) : null
  );

  async function confirmRedeem() {
    setBusy(true);
    setError(null);
    try {
      const res = await redeemUserReward(createClient(), item.userReward.id);
      trackEvent('reward_redeemed', { rewardId: item.reward.id, kind: item.reward.kind });
      setRedeemedAt(res.redeemedAt);
      setConfirming(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not redeem reward.');
    } finally {
      setBusy(false);
    }
  }

  const isRedeemed = redeemedAt !== null;

  return (
    <article className={isRedeemed ? 'ticket ticket--redeemed' : 'ticket'}>
      <div className="ticket__main">
        <div className="row-split">
          <span className="chip chip--linen">{formatKind(item.reward.kind)}</span>
          {item.reward.value && (
            <span className={isRedeemed ? 'chip chip--linen mono' : 'chip chip--gold mono'}>
              {item.reward.value}
            </span>
          )}
        </div>
        <h3>{item.reward.label}</h3>
        <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>
          {item.cafeName} · unlocked {formatDate(item.userReward.granted_at)}
        </p>
      </div>

      <div className="ticket__stub">
        {item.code && (
          <div className="ticket__code-wrap">
            <span className="muted" style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Show barista
            </span>
            <strong className="ticket__code">{item.code}</strong>
          </div>
        )}

        {isRedeemed ? (
          <span className="chip" style={{ alignSelf: 'flex-start' }}>
            <CheckIcon size={13} />
            Redeemed {formatDate(redeemedAt)}
          </span>
        ) : confirming ? (
          <div className="ticket__confirm">
            <p className="muted" style={{ margin: 0, fontSize: '0.82rem' }}>
              Show this code to the barista, then confirm — cannot be undone.
            </p>
            <div className="ticket__actions">
              <button type="button" className="btn btn--sm" onClick={confirmRedeem} disabled={busy}>
                {busy ? 'Redeeming…' : 'Confirm'}
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setConfirming(false)}
                disabled={busy}
              >
                Cancel
              </button>
            </div>
            {error && <p className="error" style={{ margin: 0 }}>{error}</p>}
          </div>
        ) : (
          <button
            type="button"
            className="btn btn--sm"
            onClick={() => setConfirming(true)}
          >
            <TicketIcon size={15} />
            Redeem at counter
          </button>
        )}
      </div>
    </article>
  );
}

export function RewardWallet({ rewards }: { rewards: UnlockedReward[] }) {
  if (rewards.length === 0) {
    return (
      <div className="empty-card">
        <p className="muted" style={{ margin: '0 0 1rem' }}>
          No rewards unlocked yet — complete a quest with a perk ribbon to earn barista codes.
        </p>
        <Link className="btn btn--sm" href="/quests">
          Explore quests
        </Link>
      </div>
    );
  }

  return (
    <div className="ticket-grid">
      {rewards.map((item) => (
        <RewardTicket key={item.userReward.id} item={item} />
      ))}
    </div>
  );
}
