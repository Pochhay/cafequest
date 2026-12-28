'use client';

import type { AnalyticsEventName } from '@cafequest/types';
import type { PostHog } from 'posthog-js';

const POSTHOG_KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim() ?? '';
const POSTHOG_HOST = process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim() || 'https://us.i.posthog.com';

let clientPromise: Promise<PostHog | null> | null = null;

/**
 * Lazy-load PostHog only after hydration and only when NEXT_PUBLIC_POSTHOG_KEY
 * is configured. Zero bundle overhead and zero network traffic when unset.
 */
function getPostHog(): Promise<PostHog | null> {
  if (typeof window === 'undefined' || !POSTHOG_KEY) {
    return Promise.resolve(null);
  }
  if (!clientPromise) {
    clientPromise = import('posthog-js')
      .then(({ default: posthog }) => {
        posthog.init(POSTHOG_KEY, {
          api_host: POSTHOG_HOST,
          person_profiles: 'identified_only',
          capture_pageview: false,
          autocapture: false,
        });
        return posthog;
      })
      .catch(() => null);
  }
  return clientPromise;
}

/** Identify by opaque Supabase user UUID only — never send email or name. */
export function identifyUser(userId: string | null): void {
  if (!POSTHOG_KEY) return;
  void getPostHog().then((ph) => {
    if (!ph) return;
    if (userId) ph.identify(userId);
    else ph.reset();
  });
}

export function trackPageView(url: string): void {
  if (!POSTHOG_KEY) return;
  void getPostHog().then((ph) => {
    ph?.capture('$pageview', { $current_url: url });
  });
}

export function trackEvent(
  name: AnalyticsEventName,
  props?: Record<string, string | number | boolean | null | undefined>
): void {
  if (!POSTHOG_KEY) return;
  void getPostHog().then((ph) => {
    ph?.capture(name, props);
  });
}
