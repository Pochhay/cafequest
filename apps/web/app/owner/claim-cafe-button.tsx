'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { claimCafe } from '@cafequest/api-client';
import { createClient } from '../../utils/supabase/client';
import { trackEvent } from '../../utils/analytics';

export function ClaimCafeButton({ cafeId }: { cafeId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function claim() {
    setBusy(true);
    setError(null);
    try {
      await claimCafe(createClient(), cafeId);
      trackEvent('cafe_claimed', { cafeId });
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Claim failed.');
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="btn" onClick={claim} disabled={busy}>
        {busy ? 'Claiming…' : 'Claim'}
      </button>
      {error && <span className="error"> {error}</span>}
    </>
  );
}
