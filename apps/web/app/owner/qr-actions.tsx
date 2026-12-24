'use client';

import { useState } from 'react';
import { CheckIcon, CopyIcon, PrinterIcon } from '../../components/icons';

export function QrActions({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked — URL stays visible above for manual copy.
    }
  }

  return (
    <div className="qr-actions no-print">
      <button type="button" className="btn btn--ghost btn--sm" onClick={copy}>
        {copied ? <CheckIcon size={15} /> : <CopyIcon size={15} />}
        {copied ? 'Copied' : 'Copy link'}
      </button>
      <button type="button" className="btn btn--sm" onClick={() => window.print()}>
        <PrinterIcon size={15} />
        Print QR
      </button>
    </div>
  );
}
