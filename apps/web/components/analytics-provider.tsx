'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { identifyUser, trackPageView } from '../utils/analytics';

/** Mount once in RootLayout. Strictly no-ops when NEXT_PUBLIC_POSTHOG_KEY is unset. */
export function AnalyticsProvider({ userId }: { userId: string | null }) {
  const pathname = usePathname();
  const prevUserId = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    trackPageView(window.location.href);
  }, [pathname]);

  useEffect(() => {
    if (prevUserId.current === userId) return;
    // Skip resetting on initial anonymous mount.
    if (prevUserId.current === undefined && userId === null) {
      prevUserId.current = null;
      return;
    }
    prevUserId.current = userId;
    identifyUser(userId);
  }, [userId]);

  return null;
}
