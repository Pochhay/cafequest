import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

/** Convenience alias so /scan opens the in-app counter QR scanner. */
export default function ScanPage() {
  redirect('/checkin');
}
