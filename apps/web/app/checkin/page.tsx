import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCafe } from '@cafequest/api-client';
import { createClient } from '../../utils/supabase/server';
import { getSessionUser } from '../../utils/supabase/session';
import { MapPinIcon, QrIcon } from '../../components/icons';
import { QrCheckIn } from './qr-check-in';

export const dynamic = 'force-dynamic';

/**
 * QR deep-link landing page. Café QR codes encode /checkin?cafe=<id>&token=<qr_secret>;
 * the token is only relayed to the record_check_in RPC, which does the verification.
 */
export default async function CheckInPage({
  searchParams,
}: {
  searchParams: Promise<{ cafe?: string; token?: string }>;
}) {
  const { cafe: cafeId, token } = await searchParams;

  if (!cafeId || !token) {
    return (
      <main className="container container--narrow reveal">
        <div className="page-head">
          <h1>Check in</h1>
        </div>
        <div className="card">
          <p className="error" style={{ marginTop: 0 }}>
            Invalid check-in link. Scan the QR code at the café counter.
          </p>
          <div className="hero-actions" style={{ marginTop: '1rem' }}>
            <Link className="btn btn--sm" href="/cafes">
              Browse cafés
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const user = await getSessionUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/checkin?cafe=${cafeId}&token=${token}`)}`);
  const supabase = await createClient();

  const cafe = await getCafe(supabase, cafeId);
  if (!cafe) {
    return (
      <main className="container container--narrow reveal">
        <h1>Check in</h1>
        <p className="error">Café not found.</p>
      </main>
    );
  }

  return (
    <main className="container container--narrow reveal">
      <div className="page-head">
        <span className="eyebrow">
          <QrIcon size={13} />
          Counter QR Check-in
        </span>
        <h1>{cafe.name}</h1>
        {cafe.address && (
          <p className="muted" style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <MapPinIcon size={16} />
            {cafe.address}
          </p>
        )}
      </div>

      <div className="card">
        {cafe.category && <span className="chip" style={{ marginBottom: '0.75rem' }}>{cafe.category}</span>}
        <p className="muted" style={{ marginTop: 0 }}>
          Confirm below to stamp your passport and claim your check-in XP.
        </p>
        <QrCheckIn cafeId={cafe.id} qrToken={token} />
      </div>
    </main>
  );
}
