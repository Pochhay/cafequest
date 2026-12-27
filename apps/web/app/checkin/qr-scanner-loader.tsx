'use client';

import dynamic from 'next/dynamic';

const DynamicQrScanner = dynamic(() => import('./qr-scanner').then((m) => m.QrScanner), {
  ssr: false,
  loading: () => (
    <div className="scanner-frame">
      <div className="scanner-placeholder">Loading camera scanner…</div>
    </div>
  ),
});

export function QrScannerLoader() {
  return <DynamicQrScanner />;
}
