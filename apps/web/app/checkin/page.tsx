import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCafe } from '@cafequest/api-client';
import { isValidUuid } from '@cafequest/domain';
import { createClient } from '../../utils/supabase/server';
import { getSessionUser } from '../../utils/supabase/session';
import { MapPinIcon, QrIcon } from '../../components/icons';
import { QrCheckIn } from './qr-check-in';
import { QrScannerLoader } from './qr-scanner-loader';

export const dynamic = 'force-dynamic';

/**
 * QR check-in & in-app scanner route.
 *   - With ?cafe=<id>&token=<qr_secret>: relays token to record_check_in RPC.
 *   - Without params (or partial link): opens the in-app camera/photo QR scanner.
 */
export default async function CheckInPage({
  searchParams,
}: {
  searchParams: Promise<{ cafe?: string; token?: string }>;
}) {
  const { cafe: cafeId, token } = await searchParams;

  if (!cafeId || !token || !isValidUuid(cafeId)) {
    const partialLink = Boolean(cafeId) || Boolean(token);
    return (
      <main className="container container--narrow reveal">
        <div className="page-head">
          <span className="eyebrow">
            <QrIcon size={13} />
            Counter Check-in
          </span>
          <h1>Scan a café QR</h1>
          <p className="muted">
            Scan the QR card at the counter to stamp your passport and earn XP.
          </p>
        </div>

        <div className="card card-stack">
          {partialLink && (
            <p className="error" style={{ margin: 0 }}>
              That check-in link was invalid or incomplete. Scan the café&apos;s QR code again below.
            </p>
          )}
          <QrScannerLoader />
        </div>

        <p className="muted" style={{ marginTop: '1.1rem', textAlign: 'center' }}>
          Not at the counter? <Link href="/cafes">Browse cafés</Link> for GPS check-in within 100m.
        </p>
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
